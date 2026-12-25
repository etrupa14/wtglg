import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { expandMapsLink } = await import("./maps-links");
const { parseLocation } = await import("./submissions/location");

const FULL = "https://www.google.com/maps/place/Kermit/@9.78,126.15,17z/data=!3d9.7869!4d126.1563";
const redirect = (location: string, status = 302) => new Response(null, { status, headers: { location } });

afterEach(() => vi.unstubAllGlobals());

describe("expandMapsLink", () => {
  it("follows a maps.app.goo.gl link to the full Google Maps address with the pin", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(redirect(FULL));
    vi.stubGlobal("fetch", fetchMock);
    const out = await expandMapsLink("https://maps.app.goo.gl/AbC123");
    expect(out).toBe(FULL);
    expect(parseLocation(out)).toEqual({ lat: 9.7869, lng: 126.1563 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("accepts a link pasted without https:// and follows several hops", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(redirect("https://goo.gl/maps/xyz")).mockResolvedValueOnce(redirect(FULL)));
    expect(await expandMapsLink("maps.app.goo.gl/AbC123")).toBe(FULL);
  });

  it("unwraps Google's consent page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(redirect(`https://consent.google.com/m?continue=${encodeURIComponent(FULL)}`)));
    expect(await expandMapsLink("https://maps.app.goo.gl/AbC123")).toBe(FULL);
  });

  it("never follows a redirect off Google", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(redirect("https://evil.example/maps/@1,2")).mockResolvedValue(redirect(FULL));
    vi.stubGlobal("fetch", fetchMock);
    expect(await expandMapsLink("https://maps.app.goo.gl/AbC123")).toBe("https://maps.app.goo.gl/AbC123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("only follows redirects to the explicit Google host list, not to look-alikes or other subdomains", async () => {
    for (const host of ["evil.google.com", "mail.google.com", "google.com.evil.example", "notgoogle.com", "maps.google.de", "google.ru", "storage.googleapis.com"]) {
      const fetchMock = vi.fn().mockResolvedValueOnce(redirect(`https://${host}/maps/@1,2`)).mockResolvedValue(redirect(FULL));
      vi.stubGlobal("fetch", fetchMock);
      expect(await expandMapsLink("https://maps.app.goo.gl/AbC123")).toBe("https://maps.app.goo.gl/AbC123");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
    for (const host of ["google.com", "www.google.com", "maps.google.com", "google.com.ph", "www.google.com.ph", "maps.google.com.ph"]) {
      const target = `https://${host}/maps/place/X/@9.78,126.15,17z/data=!3d9.7869!4d126.1563`;
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(redirect(target)));
      expect(await expandMapsLink("https://maps.app.goo.gl/AbC123")).toBe(target);
    }
  });

  it("never fetches anything that isn't a short Maps link", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const input of ["9.78, 126.15", FULL, "http://169.254.169.254/latest", "https://localhost/x", ""]) {
      expect(await expandMapsLink(input)).toBe(input.trim());
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives up on errors, loops and non-redirect answers", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    expect(await expandMapsLink("https://maps.app.goo.gl/A")).toBe("https://maps.app.goo.gl/A");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("ok", { status: 200 })));
    expect(await expandMapsLink("https://maps.app.goo.gl/A")).toBe("https://maps.app.goo.gl/A");
    const loop = vi.fn().mockResolvedValue(redirect("https://maps.app.goo.gl/A"));
    vi.stubGlobal("fetch", loop);
    expect(await expandMapsLink("https://maps.app.goo.gl/A")).toBe("https://maps.app.goo.gl/A");
    expect(loop).toHaveBeenCalledTimes(5);
  });
});
