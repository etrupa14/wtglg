import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { fetchPage, formatHours, mapPage, parsePageLink, failureFor, FETCH_MESSAGES } from "./facebook";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("parsePageLink", () => {
  it.each([
    ["https://www.facebook.com/TidalCafe", "TidalCafe", "https://facebook.com/tidalcafe"],
    ["https://m.facebook.com/TidalCafe/?mibextid=abc&fbclid=1", "TidalCafe", "https://facebook.com/tidalcafe"],
    ["fb.com/tidal.cafe/about", "tidal.cafe", "https://facebook.com/tidal.cafe"],
    ["https://www.facebook.com/profile.php?id=100063123456789&sk=about", "100063123456789", "https://facebook.com/profile.php?id=100063123456789"],
    ["https://www.facebook.com/pages/Tidal-Cafe/123456789012", "123456789012", "https://facebook.com/pages/123456789012"],
  ])("%s is a page", (link, ref, pageUrl) => expect(parsePageLink(link)).toEqual({ ok: true, ref, pageUrl }));

  it.each([
    ["https://www.facebook.com/groups/123/posts/456", "group"],
    ["https://www.facebook.com/people/Some-One/100012345678901/", "profile"],
    ["https://www.facebook.com/TidalCafe/posts/987654321", "post"],
    ["https://www.facebook.com/TidalCafe/photos/a.1/2/", "post"],
    ["https://www.facebook.com/permalink.php?story_fbid=1&id=2", "post"],
    ["https://www.facebook.com/share/p/abc/", "post"],
    ["https://www.facebook.com/reel/123", "post"],
    ["https://www.instagram.com/tidal", "not_facebook"],
    ["https://facebook.com.evil.example/tidal", "not_facebook"],
    ["https://www.facebook.com/", "invalid"],
    ["https://www.facebook.com/profile.php?id=abc", "invalid"],
    ["nonsense here", "invalid"],
    ["https://user:pw@facebook.com/tidal", "invalid"],
  ])("%s is rejected as %s", (link, reason) => expect(parsePageLink(link)).toEqual({ ok: false, reason }));
});

describe("mapPage", () => {
  const link = { ref: "tidalcafe", pageUrl: "https://facebook.com/tidalcafe" };

  it("maps the public details to form fields and nothing else", () => {
    const page = mapPage(
      {
        name: "  Tidal   Cafe ",
        about: "Coffee over the water.\nOpen daily.",
        category: "Cafe",
        category_list: [{ name: "Coffee Shop" }],
        location: { street: "Tourism Rd", city: "General Luna", latitude: 9.7869, longitude: 126.1563 },
        phone: "+63 917 123 4567",
        website: "https://www.facebook.com/tidalcafe https://tidalcafe.ph/menu",
        hours: { mon_1_open: "08:00", mon_1_close: "17:00", tue_1_open: "08:00", tue_1_close: "17:00", sat_1_open: "09:00", sat_1_close: "12:00" },
        link: "https://www.facebook.com/TidalCafe/",
        likes: 10,
        photos: ["x"],
      },
      link,
    );
    expect(page).toEqual({
      name: "Tidal Cafe",
      description: "Coffee over the water. Open daily.",
      address: "Tourism Rd, General Luna",
      pin: "9.7869, 126.1563",
      phone: "+63 917 123 4567",
      website: "https://tidalcafe.ph/menu",
      hours: "Mon-Tue 08:00-17:00, Sat 09:00-12:00",
      facebook: "https://facebook.com/tidalcafe",
      categoryHint: "Coffee Shop",
    });
  });

  it("leaves unusable values empty: pins outside the Philippines, no name", () => {
    expect(mapPage({ name: "X Cafe", location: { latitude: 35.6, longitude: 139.7 }, single_line_address: "Tokyo" }, link)).toMatchObject({ pin: "", address: "Tokyo" });
    expect(mapPage({ about: "no name" }, link)).toBeNull();
    expect(mapPage("junk", link)).toBeNull();
  });

  it("formats hours compactly", () => {
    expect(formatHours({ mon_1_open: "08:00", mon_1_close: "12:00", mon_2_open: "13:00", mon_2_close: "17:00" })).toBe("Mon 08:00-12:00 & 13:00-17:00");
    expect(formatHours(undefined)).toBe("");
  });
});

describe("failureFor", () => {
  it("separates permission, rate limit and not found", () => {
    expect(failureFor(400, { error: { code: 10 } })).toBe("permission");
    expect(failureFor(400, { error: { code: 100, message: "(#100) Object does not exist, cannot be loaded due to missing permission or reviewable feature. This endpoint requires the 'Page Public Metadata Access' feature." } })).toBe("permission");
    expect(failureFor(400, { error: { code: 100, message: "(#100) Unknown path components" } })).toBe("not_found");
    expect(failureFor(403, { error: { code: 200 } })).toBe("permission");
    expect(failureFor(400, { error: { code: 4 } })).toBe("rate_limited");
    expect(failureFor(429, null)).toBe("rate_limited");
    expect(failureFor(400, { error: { code: 100, error_subcode: 33 } })).toBe("not_found");
    expect(failureFor(500, null)).toBe("unavailable");
  });
});

describe("fetchPage", () => {
  const link = { ref: "tidalcafe", pageUrl: "https://facebook.com/tidalcafe" };
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("does nothing without configuration", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "");
    vi.stubEnv("FACEBOOK_APP_SECRET", "");
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(await fetchPage(link)).toEqual({ ok: false, code: "not_configured" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("calls only the fixed Graph host with the field list and a proof, and keeps the secret out of the URL", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "1234567890");
    vi.stubEnv("FACEBOOK_APP_SECRET", "s3cret");
    vi.stubEnv("FACEBOOK_GRAPH_VERSION", "");
    const spy = vi.fn().mockResolvedValue(ok({ name: "Tidal Cafe" }));
    vi.stubGlobal("fetch", spy);
    const result = await fetchPage(link);
    expect(result).toMatchObject({ ok: true, page: { name: "Tidal Cafe", facebook: "https://facebook.com/tidalcafe" } });

    const [url, init] = spy.mock.calls[0];
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe("https://graph.facebook.com/v23.0/tidalcafe");
    expect(u.searchParams.get("fields")).toBe("name,about,category,category_list,location,single_line_address,phone,website,hours,link");
    expect(u.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "s3cret").update("1234567890|s3cret").digest("hex"));
    expect(url).not.toContain("s3cret");
    expect(init.headers.authorization).toBe("Bearer 1234567890|s3cret");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("uses a valid configured version and ignores a malformed one", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "1");
    vi.stubEnv("FACEBOOK_APP_SECRET", "s");
    const spy = vi.fn().mockImplementation(async () => ok({ name: "A" }));
    vi.stubGlobal("fetch", spy);
    vi.stubEnv("FACEBOOK_GRAPH_VERSION", "v21.0");
    await fetchPage(link);
    vi.stubEnv("FACEBOOK_GRAPH_VERSION", "../evil");
    await fetchPage(link);
    expect(spy.mock.calls[0][0]).toContain("/v21.0/");
    expect(spy.mock.calls[1][0]).toContain("/v23.0/");
  });

  it("degrades to a readable code for Graph errors, timeouts and odd answers", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "1");
    vi.stubEnv("FACEBOOK_APP_SECRET", "s");
    const cases: [() => Promise<Response>, string][] = [
      [async () => ok({ error: { code: 10, message: "(#10) This endpoint requires the 'Page Public Metadata Access' feature" } }, 400), "permission"],
      [async () => ok({ error: { code: 4 } }, 400), "rate_limited"],
      [async () => ok({ error: { code: 100, error_subcode: 33 } }, 400), "not_found"],
      [async () => ok({ about: "no name" }), "not_found"],
      [async () => new Response("<html>", { status: 502 }), "unavailable"],
      [async () => { throw new DOMException("timed out", "TimeoutError"); }, "unavailable"],
    ];
    for (const [impl, code] of cases) {
      vi.stubGlobal("fetch", vi.fn().mockImplementation(impl));
      expect(await fetchPage(link)).toEqual({ ok: false, code });
    }
    expect(FETCH_MESSAGES.not_configured).toMatch(/isn't set up yet/);
    expect(FETCH_MESSAGES.not_found).toMatch(/didn't return this page/);
  });
});
