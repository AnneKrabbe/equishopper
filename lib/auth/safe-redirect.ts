/**
 * Restrict post-auth navigation to known, same-site destinations.
 * Prevents open redirects through ?redirect= when signing in/up.
 */
export function safeAuthRedirect(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  let url: URL;
  try {
    url = new URL(value, "https://equishopper.dk");
  } catch {
    return "/";
  }
  if (url.origin !== "https://equishopper.dk") return "/";
  const allowed =
    ["/annoncer", "/favorites", "/soegeagenter", "/kurv", "/mine-ordrer"].includes(url.pathname) ||
    /^\/listing\/[a-f0-9-]{8,40}$/i.test(url.pathname) ||
    url.pathname === "/checkout/start";
  if (!allowed) return "/";
  if (url.pathname === "/checkout/start") {
    const listing = url.searchParams.get("listing") || "";
    return /^[a-f0-9]{8}-[a-f0-9-]{27,}$/i.test(listing)
      ? `/checkout/start?listing=${encodeURIComponent(listing)}`
      : "/";
  }
  return url.pathname;
}
