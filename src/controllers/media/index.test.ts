import { expect } from "chai";
import {
  ensureSecureUrl,
  isKnownMediaHost,
  isBlockedAddress,
  getMimeType,
} from "./index";

describe("Media ingestion guards (SSRF, file type)", () => {
  it("should block private, loopback, link-local and metadata addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.9",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "not-an-ip",
    ]) {
      expect(isBlockedAddress(ip), ip).to.equal(true);
    }
  });

  it("should allow public addresses", () => {
    expect(isBlockedAddress("8.8.8.8")).to.equal(false);
    expect(isBlockedAddress("2606:4700:4700::1111")).to.equal(false);
  });

  it("should match allowed hosts exactly or by *.suffix", () => {
    expect(isKnownMediaHost("uploads.example.com")).to.equal(true);
    expect(isKnownMediaHost("a.tmpfiles.test")).to.equal(true);
    expect(isKnownMediaHost("evil-uploads.example.com")).to.equal(false);
    expect(isKnownMediaHost("tmpfiles.test.evil.com")).to.equal(false);
    expect(isKnownMediaHost("eviltmpfiles.test")).to.equal(false);
  });

  it("should refuse non-https, credentials, unlisted hosts and literal IPs", () => {
    for (const url of [
      "http://uploads.example.com/a.jpg",
      "https://user:pw@uploads.example.com/a.jpg",
      "https://other.example.com/a.jpg",
      "https://127.0.0.1/a.jpg",
      "not a url",
    ]) {
      expect(() => ensureSecureUrl(url), url)
        .to.throw()
        .with.property("code", "kyc_upload_invalid");
    }
    expect(
      ensureSecureUrl("https://uploads.example.com/a.jpg").hostname,
    ).to.equal("uploads.example.com");
  });

  it("should detect file type from magic bytes only", () => {
    expect(getMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).to.equal(
      "image/jpeg",
    );
    expect(
      getMimeType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      ),
    ).to.equal("image/png");
    expect(getMimeType(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).to.equal(
      "image/webp",
    );
    expect(getMimeType(Buffer.from("%PDF-1.7"))).to.equal("application/pdf");
    expect(getMimeType(Buffer.from("<html><script>"))).to.equal(null);
  });
});
