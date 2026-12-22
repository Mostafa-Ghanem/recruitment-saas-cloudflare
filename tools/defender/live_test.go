//go:build live

// Runs the agent's real Defender call on Windows. Used by the defender-live workflow.
package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestRealDefenderReleasesACleanFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "clean.pdf")
	if err := os.WriteFile(path, []byte("%PDF-1.4\n%%EOF\n"), 0600); err != nil {
		t.Fatal(err)
	}
	status, err := defender(path)
	if err != nil || status != "clean" {
		t.Fatalf("status=%q err=%v", status, err)
	}
}

// Needs real-time protection off, or Windows removes the file before the scan.
func TestRealDefenderBlocksTheTestFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "eicar.com")
	text := `X5O!P%@AP[4\PZX54(P^)7CC)7}$` + `EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`
	if err := os.WriteFile(path, []byte(text), 0600); err != nil {
		t.Fatal(err)
	}
	status, err := mpScan(context.Background(), path)
	if err != nil || status != "infected" {
		t.Fatalf("status=%q err=%v", status, err)
	}
}
