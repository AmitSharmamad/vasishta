// Service and provider marks: the brand's own glyph (Simple Icons, one colour,
// drawn in currentColor so it reads in the same ink as a Lucide glyph) keyed
// by catalog slug, and a letter tile for any brand Simple Icons does not carry
// (OpenAI and Twilio among them). The third tier of the register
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
import type { ComponentProps, ComponentType } from "react";
import type { IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

type BrandProps = ComponentProps<typeof SiStripe>;
type Brand = ComponentType<BrandProps>;

/** Slack's mark, as Simple Icons drew it until version 13: later versions no longer carry it. */
function Slack({ title = "Slack", size = 24, ...others }: BrandProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} fill="currentColor" viewBox="0 0 24 24" {...others}>
      <title>{title}</title>
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  );
}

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
  "slack": Slack,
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
