// Service and provider marks: the brand's own glyph (Simple Icons, one colour,
// drawn in currentColor so it reads in the same ink as a Lucide glyph) keyed
// by catalog slug, and a letter tile for any brand Simple Icons does not carry
// (Slack, OpenAI and Twilio among them). The third tier of the register
// (lib/icons.tsx); the only other file allowed to import an icon set.
import {
  Si1password,
  SiAdyen,
  SiAirtable,
  SiAlgolia,
  SiAnthropic,
  SiAsana,
  SiAtlassian,
  SiAuth0,
  SiBigcommerce,
  SiBookingdotcom,
  SiBox,
  SiCalendly,
  SiClerk,
  SiCloudflare,
  SiDatadog,
  SiDeepseek,
  SiDigitalocean,
  SiDiscord,
  SiElastic,
  SiExpedia,
  SiFigma,
  SiFlydotio,
  SiGithub,
  SiGitlab,
  SiGmail,
  SiGoogle,
  SiGoogleadmob,
  SiGoogleadsense,
  SiGoogleanalytics,
  SiGoogleappsscript,
  SiGooglecalendar,
  SiGooglechat,
  SiGooglechrome,
  SiGoogleclassroom,
  SiGooglecloud,
  SiGoogledisplayandvideo360,
  SiGoogledocs,
  SiGoogledrive,
  SiGoogleforms,
  SiGooglegemini,
  SiGooglekeep,
  SiGooglemeet,
  SiGooglesearchconsole,
  SiGooglesheets,
  SiGoogleslides,
  SiGoogletagmanager,
  SiGoogletasks,
  SiGreenhouse,
  SiHelpscout,
  SiHubspot,
  SiHuggingface,
  SiIntercom,
  SiLinear,
  SiMailchimp,
  SiMailgun,
  SiMeta,
  SiMistralai,
  SiNotion,
  SiOllama,
  SiOpenrouter,
  SiPagerduty,
  SiPaypal,
  SiPostgresql,
  SiPosthog,
  SiPython,
  SiQdrant,
  SiQuickbooks,
  SiQwen,
  SiSentry,
  SiSnowflake,
  SiSnyk,
  SiSpotify,
  SiStripe,
  SiTailscale,
  SiTemporal,
  SiUber,
  SiUbereats,
  SiVercel,
  SiVimeo,
  SiVonage,
  SiWebflow,
  SiWoocommerce,
  SiX,
  SiXero,
  SiYoutube,
  SiZendesk,
  SiZoom,
} from "@icons-pack/react-simple-icons";
import type { IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

type Brand = typeof SiStripe;

/** Catalog slug (or model provider) → its mark. Google and Uber products share their parent's. */
const MARKS: Record<string, Brand> = {
  "adyen": SiAdyen,
  "airtable": SiAirtable,
  "algolia": SiAlgolia,
  "anthropic": SiAnthropic,
  "asana": SiAsana,
  "atlassian": SiAtlassian,
  "auth0": SiAuth0,
  "bigcommerce": SiBigcommerce,
  "bookingcom": SiBookingdotcom,
  "box": SiBox,
  "calendly": SiCalendly,
  "clerk": SiClerk,
  "cloudflare": SiCloudflare,
  "datadog": SiDatadog,
  "deepseek": SiDeepseek,
  "digitalocean": SiDigitalocean,
  "discord": SiDiscord,
  "elastic": SiElastic,
  "expediarapid": SiExpedia,
  "figma": SiFigma,
  "flyio": SiFlydotio,
  "gemini": SiGooglegemini,
  "github": SiGithub,
  "gitlab": SiGitlab,
  "google": SiGoogle,
  "google-admin": SiGoogle,
  "google-admob": SiGoogleadmob,
  "google-adsense": SiGoogleadsense,
  "google-alertcenter": SiGoogle,
  "google-analyticsadmin": SiGoogleanalytics,
  "google-analyticsdata": SiGoogleanalytics,
  "google-appsmarket": SiGoogle,
  "google-bidmanager": SiGoogledisplayandvideo360,
  "google-businessprofileperformance": SiGoogle,
  "google-calendar": SiGooglecalendar,
  "google-chat": SiGooglechat,
  "google-chromemanagement": SiGooglechrome,
  "google-chromepolicy": SiGooglechrome,
  "google-classroom": SiGoogleclassroom,
  "google-cloudidentity": SiGoogle,
  "google-cloudsearch": SiGooglecloud,
  "google-content": SiGoogle,
  "google-displayvideo": SiGoogledisplayandvideo360,
  "google-docs": SiGoogledocs,
  "google-drive": SiGoogledrive,
  "google-driveactivity": SiGoogle,
  "google-drivelabels": SiGoogle,
  "google-forms": SiGoogleforms,
  "google-gmail": SiGmail,
  "google-groupsmigration": SiGoogle,
  "google-groupssettings": SiGoogle,
  "google-keep": SiGooglekeep,
  "google-licensing": SiGoogle,
  "google-meet": SiGooglemeet,
  "google-merchantapi": SiGoogle,
  "google-mybusinessaccounts": SiGoogle,
  "google-mybusinessinfo": SiGoogle,
  "google-people": SiGoogle,
  "google-postmaster": SiGoogle,
  "google-reseller": SiGoogle,
  "google-script": SiGoogleappsscript,
  "google-searchconsole": SiGooglesearchconsole,
  "google-sheets": SiGooglesheets,
  "google-slides": SiGoogleslides,
  "google-tagmanager": SiGoogletagmanager,
  "google-tasks": SiGoogletasks,
  "google-vault": SiGoogle,
  "google-verifiedaccess": SiGoogle,
  "google-wallet": SiGoogle,
  "google-workspaceevents": SiGoogle,
  "google-youtube": SiYoutube,
  "google-youtubeanalytics": SiYoutube,
  "google-youtubereporting": SiYoutube,
  "greenhouse": SiGreenhouse,
  "helpscout": SiHelpscout,
  "hubspot": SiHubspot,
  "huggingface": SiHuggingface,
  "intercom": SiIntercom,
  "linear": SiLinear,
  "mailchimp": SiMailchimp,
  "mailgun": SiMailgun,
  "meta": SiMeta,
  "mistral": SiMistralai,
  "notion": SiNotion,
  "ollama": SiOllama,
  "onepassword": Si1password,
  "openrouter": SiOpenrouter,
  "pagerduty": SiPagerduty,
  "paypal": SiPaypal,
  "postgres": SiPostgresql,
  "postgresql": SiPostgresql,
  "posthog": SiPosthog,
  "python": SiPython,
  "qdrant": SiQdrant,
  "quickbooks": SiQuickbooks,
  "qwen": SiQwen,
  "sentry": SiSentry,
  "snowflake": SiSnowflake,
  "snyk": SiSnyk,
  "spotify": SiSpotify,
  "stripe": SiStripe,
  "tailscale": SiTailscale,
  "temporal": SiTemporal,
  "uber-ads": SiUber,
  "uber-direct": SiUber,
  "uber-eats": SiUbereats,
  "uber-eats-classic": SiUbereats,
  "uber-guest-rides": SiUber,
  "uber-health": SiUber,
  "uber-identity": SiUber,
  "uber-scaled-solutions": SiUber,
  "vercel": SiVercel,
  "vimeo": SiVimeo,
  "vonage": SiVonage,
  "webflow": SiWebflow,
  "woocommerce": SiWoocommerce,
  "x-ai": SiX,
  "xai": SiX,
  "xero": SiXero,
  "zendesk": SiZendesk,
  "zoom": SiZoom,
};

/** The slug's mark when it has one — a family slug (google-gmail) falls
 *  back to its parent (google). */
export function hasMark(slug: string): boolean {
  const key = slug.toLowerCase();
  return key in MARKS || key.split(/[-/]/)[0] in MARKS;
}

/** A service's mark as an app icon: it takes the same classes as a register
 *  icon (size and ink), and keeps a Lucide glyph's 2px inset, so a dock or a
 *  grid of apps reads at one size and one colour whether a tile carries a
 *  brand or a glyph. Without a brand, a letter in a Lucide-weight square. */
export function brandIcon(slug: string): IconType {
  const key = slug.toLowerCase();
  const Glyph = MARKS[key] ?? MARKS[key.split(/[-/]/)[0]];
  function BrandIcon({ className }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0", className)}>
        {Glyph ? (
          <Glyph size={20} x={2} y={2} title="" />
        ) : (
          <Letter slug={slug} />
        )}
      </svg>
    );
  }
  return BrandIcon as unknown as IconType;
}

/** The letter for a brand without a mark: one letter in a Lucide-weight square,
 *  drawn the same wherever a mark is missing. */
function Letter({ slug }: { slug: string }) {
  return (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="1.75" />
      <text x="12" y="16.5" textAnchor="middle" fontSize="12" fontWeight="600" fill="currentColor">
        {slug.charAt(0).toUpperCase()}
      </text>
    </>
  );
}

/** A service's or provider's mark at icon size — the brand glyph, or a
 *  one-letter tile in the same box so a row of marks keeps one edge. */
export function Mark({ slug, className }: { slug: string; className?: string }) {
  const key = slug.toLowerCase();
  const Glyph = MARKS[key] ?? MARKS[key.split(/[-/]/)[0]];
  if (Glyph) return <Glyph className={cn("size-4 shrink-0", className)} aria-hidden />;
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0", className)}>
      <Letter slug={slug} />
    </svg>
  );
}
