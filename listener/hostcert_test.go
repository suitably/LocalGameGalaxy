package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/x509"
	"encoding/pem"
	"os"
	"testing"
	"time"
)

// The companion server writes its certificates itself (server/src/core/hostLink/certificate.ts,
// no library). The fixtures in testdata came from that code; server/test/host_link_interop.test.js
// fails when its output no longer has their shape.
func TestServerCertificateParses(t *testing.T) {
	for file, notAfter := range map[string]int{
		"testdata/host-cert-utctime.pem":         2049,
		"testdata/host-cert-generalizedtime.pem": 2060,
	} {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		block, _ := pem.Decode(raw)
		if block == nil {
			t.Fatalf("%s: no PEM block", file)
		}
		cert, err := x509.ParseCertificate(block.Bytes)
		if err != nil {
			t.Fatalf("%s: %v", file, err)
		}
		key, ok := cert.PublicKey.(*ecdsa.PublicKey)
		if !ok || key.Curve != elliptic.P256() {
			t.Fatalf("%s: not a P-256 key", file)
		}
		if cert.Version != 3 || cert.Subject.CommonName != "nexumia-host" ||
			!cert.BasicConstraintsValid || cert.IsCA {
			t.Fatalf("%s: unexpected fields", file)
		}
		if cert.NotAfter.Year() != notAfter {
			t.Fatalf("%s: notAfter %v", file, cert.NotAfter)
		}
		roots := x509.NewCertPool()
		roots.AddCert(cert)
		if _, err := cert.Verify(x509.VerifyOptions{
			Roots:       roots,
			CurrentTime: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC),
			KeyUsages:   []x509.ExtKeyUsage{x509.ExtKeyUsageAny},
		}); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
		if err := cert.CheckSignature(cert.SignatureAlgorithm, cert.RawTBSCertificate, cert.Signature); err != nil {
			t.Fatalf("%s: signature: %v", file, err)
		}
	}
}
