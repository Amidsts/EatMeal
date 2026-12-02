import { expect } from "chai";
import {
  assertIngestableUrl,
  isAllowedUploadHost,
  isBlockedAddress,
  sniffMimeType,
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
    const allowed = ["uploads.example.com", "*.tmpfiles.test"];
    expect(isAllowedUploadHost("uploads.example.com", allowed)).to.equal(true);
    expect(isAllowedUploadHost("a.tmpfiles.test", allowed)).to.equal(true);
    expect(isAllowedUploadHost("evil-uploads.example.com", allowed)).to.equal(false);
    expect(isAllowedUploadHost("tmpfiles.test.evil.com", allowed)).to.equal(false);
    expect(isAllowedUploadHost("eviltmpfiles.test", allowed)).to.equal(false);
  });

  it("should refuse non-https, credentials, unlisted hosts and literal IPs", () => {
    for (const url of [
      "http://uploads.example.com/a.jpg",
      "https://user:pw@uploads.example.com/a.jpg",
      "https://other.example.com/a.jpg",
      "https://127.0.0.1/a.jpg",
      "not a url",
    ]) {
      expect(() => assertIngestableUrl(url), url).to.throw().with.property("code", "4025");
    }
    expect(assertIngestableUrl("https://uploads.example.com/a.jpg").hostname).to.equal(
      "uploads.example.com",
    );
  });

  it("should detect file type from magic bytes only", () => {
    expect(sniffMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).to.equal("image/jpeg");
    expect(
      sniffMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])),
    ).to.equal("image/png");
    expect(sniffMimeType(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).to.equal("image/webp");
    expect(sniffMimeType(Buffer.from("%PDF-1.7"))).to.equal("application/pdf");
    expect(sniffMimeType(Buffer.from("<html><script>"))).to.equal(null);
  });
});
