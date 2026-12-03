import { BadgeCheck, CircleHelp, Megaphone, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TIER_META, type VerificationTier } from "@/lib/domain/enums";

const TIER_ICONS: Record<VerificationTier, LucideIcon> = {
  verified_recent_hire: ShieldCheck,
  verified_active_posting: BadgeCheck,
  recruiting_activity: Megaphone,
  unconfirmed: CircleHelp,
  stale_or_suspicious: TriangleAlert,
};

/** Verification tier, always shown as icon + label so it never relies on colour alone. */
export function VerificationBadge({ tier, className }: { tier: VerificationTier; className?: string }) {
  const Icon = TIER_ICONS[tier];
  const meta = TIER_META[tier];
  return (
    <Badge tone={meta.tone} className={className} title={meta.description}>
      <Icon aria-hidden />
      {meta.label}
    </Badge>
  );
}
