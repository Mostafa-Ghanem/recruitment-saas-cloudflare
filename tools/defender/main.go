// Single-user agent. No inbound listener, local server or Cloudflare credentials.
package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

const limit = 2 << 20

var client = &http.Client{
	Timeout: 45 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

var leaseFormat = regexp.MustCompile("^[a-f0-9-]{36}$")

// MpCmdRun pads the label with a varying run of spaces.
var threatLine = regexp.MustCompile(`(?m)^Threat\s+:`)

func hash(b []byte) string { return fmt.Sprintf("%x", sha256.Sum256(b)) }

func request(base, token, path string, headers http.Header) (*http.Response, error) {
	req, err := http.NewRequest(http.MethodPost, base+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header = headers
	req.Header.Set("Authorization", "Bearer "+token)
	return client.Do(req)
}

func check(body []byte, expected string, scan func(string) (string, error)) (string, error) {
	if len(body) > limit || !bytes.HasPrefix(body, []byte("%PDF-")) || hash(body) != expected {
		return "", fmt.Errorf("invalid job")
	}
	dir, err := os.MkdirTemp("", "hireflow-")
	if err != nil {
		return "", err
	}
	defer func() {
		if os.RemoveAll(dir) != nil {
			log.Print("temporary file cleanup failed")
		}
	}()
	path := filepath.Join(dir, "input.pdf")
	if err := os.WriteFile(path, body, 0600); err != nil {
		return "", err
	}
	status, err := scan(path)
	if err != nil {
		return "", err
	}
	if status == "blocked" {
		return status, nil
	}
	after, err := os.ReadFile(path)
	if status != "clean" || err != nil || hash(after) != expected {
		return "", fmt.Errorf("unconfirmed scan")
	}
	return status, nil
}

func defender(path string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	ps := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	health := "$ErrorActionPreference='Stop'; $s=Get-MpComputerStatus; if (!$s.AntivirusEnabled -or !$s.RealTimeProtectionEnabled -or $s.AMRunningMode -ne 'Normal' -or !$s.AntivirusSignatureLastUpdated -or $s.AntivirusSignatureLastUpdated -lt (Get-Date).AddDays(-3)) {exit 1}"
	if err := exec.CommandContext(ctx, ps, "-NoProfile", "-NonInteractive", "-Command", health).Run(); err != nil {
		return "", fmt.Errorf("Defender unavailable or signatures stale")
	}
	return mpScan(ctx, path)
}

func mpScan(ctx context.Context, path string) (string, error) {
	exe := filepath.Join(os.Getenv("ProgramFiles"), "Windows Defender", "MpCmdRun.exe")
	out, err := exec.CommandContext(ctx, exe, "-Scan", "-ScanType", "3", "-File", path, "-DisableRemediation").CombinedOutput()
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	// Code 2 can also mean a scan error. Never release an uncertain result.
	if err != nil {
		if e, ok := err.(*exec.ExitError); ok && e.ExitCode() == 2 && threatLine.Match(out) {
			return "blocked", nil
		}
		return "", fmt.Errorf("inconclusive scan")
	}
	return "clean", nil
}

func process(base, token string, scan func(string) (string, error)) (bool, error) {
	res, err := request(base, token, "/claim", make(http.Header))
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	if res.StatusCode == 204 {
		return false, nil
	}
	h := make(http.Header)
	h.Set("X-Lease", res.Header.Get("X-Lease"))
	h.Set("X-Digest", res.Header.Get("X-Digest"))
	if res.StatusCode != 200 || !leaseFormat.MatchString(h.Get("X-Lease")) {
		return false, fmt.Errorf("invalid claim")
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return false, err
	}
	status, err := check(body, h.Get("X-Digest"), scan)
	if err != nil {
		return false, err
	}
	h.Set("X-Verdict", status)
	ack, err := request(base, token, "/result", h)
	if err != nil {
		return false, err
	}
	defer ack.Body.Close()
	if ack.StatusCode != 204 {
		return false, fmt.Errorf("result refused")
	}
	return true, nil
}

func main() {
	base := strings.TrimSuffix(os.Getenv("HIREFLOW_AGENT_URL"), "/")
	token := os.Getenv("HIREFLOW_AGENT_TOKEN")
	os.Unsetenv("HIREFLOW_AGENT_TOKEN")
	u, err := url.Parse(base)
	if runtime.GOOS != "windows" || err != nil || u.Scheme != "https" || u.Hostname() == "" ||
		u.User != nil || u.RequestURI() != "/" || u.Fragment != "" || len(token) < 43 {
		log.Fatal("Windows, HTTPS origin and agent token required")
	}
	for {
		ok, err := process(base, token, defender)
		if err != nil {
			log.Print("scan not confirmed, check connectivity, Defender status and configuration")
		}
		if !ok {
			time.Sleep(time.Minute)
		}
	}
}
