package main

import (
	"fmt"
	"os"
	"testing"
)

// Ways the agent could fail:
//
//	1 a scan error, unknown status or wrong digest becomes a verdict
//	2 a file changed or removed during the scan is reported clean
//	3 a removed file is reported infected without a detection
//	4 the temporary copy of a candidate file stays on the PC
//	5 the app refuses or misreads the claim or the verdict (TestAgentAgainstApp)
func TestScanBoundary(t *testing.T) {
	data := []byte("%PDF-1.4\nsynthetic\n%%EOF")
	for _, state := range []string{"clean", "infected", "changed", "removed", "failed", "unknown", "wrongDigest"} {
		t.Run(state, func(t *testing.T) {
			var path string
			expected := hash(data)
			if state == "wrongDigest" {
				expected = hash(nil)
			}
			status, err := check(data, expected, func(p string) (string, error) {
				path = p
				switch state {
				case "changed":
					return "clean", os.WriteFile(p, []byte("different"), 0600)
				case "removed":
					// Real-time protection took the file before the scan.
					if err := os.Remove(p); err != nil {
						return "", err
					}
					return "", fmt.Errorf("inconclusive scan")
				case "failed":
					return "", fmt.Errorf("offline")
				}
				return state, nil
			})
			if state == "clean" || state == "infected" {
				if status != state || err != nil {
					t.Fatal("verdict lost")
				}
			} else if err == nil || status != "" {
				t.Fatal("uncertain input released")
			}
			if path != "" {
				if _, err := os.Stat(path); !os.IsNotExist(err) {
					t.Fatal("temporary file retained")
				}
			}
		})
	}
}

// Run by apps/web/e2e/recruitment-cv.spec.ts against its server, with a
// simulated Defender: one claim, then its verdict.
func TestAgentAgainstApp(t *testing.T) {
	app := os.Getenv("HIREFLOW_TEST_APP")
	if app == "" {
		t.Skip("run by the CV end-to-end spec")
	}
	want := os.Getenv("HIREFLOW_TEST_SCAN")
	done, err := process(app, os.Getenv("HIREFLOW_TEST_TOKEN"), func(string) (string, error) {
		if want == "error" {
			return "", fmt.Errorf("inconclusive scan")
		}
		return want, nil
	})
	if want == "error" {
		if done || err == nil {
			t.Fatal("uncertain scan reported")
		}
	} else if !done || err != nil {
		t.Fatalf("done=%v err=%v", done, err)
	}
}
