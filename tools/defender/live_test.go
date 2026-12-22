//go:build live

// Runs the agent's real Defender call on Windows. Used by the defender-live workflow.
package main

import (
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
