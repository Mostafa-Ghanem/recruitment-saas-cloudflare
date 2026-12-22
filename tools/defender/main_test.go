package main

import (
	"fmt"
	"os"
	"testing"
)

func TestScanBoundary(t *testing.T) {
	data := []byte("%PDF-1.4\nsynthetic\n%%EOF")
	for _, state := range []string{"clean", "blocked", "changed", "failed", "unknown", "wrongDigest"} {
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
				case "failed":
					return "", fmt.Errorf("offline")
				}
				return state, nil
			})
			if state == "clean" || state == "blocked" {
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
