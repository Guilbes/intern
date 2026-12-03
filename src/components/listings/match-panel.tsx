import { Check, X } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Meter } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import type { Tone } from "@/lib/domain/enums";
import type { MatchResult, Qualification } from "@/lib/domain/schemas";
import type { ListingDetail } from "@/server/listings/queries";

const VERDICT: Record<MatchResult["verdict"], { label: string; tone: Tone }> = {
  strong: { label: "Strong match", tone: "good" },
  good: { label: "Good match", tone: "info" },
  stretch: { label: "Stretch", tone: "warning" },
  poor: { label: "Low match", tone: "neutral" },
};

function SkillList({ title, items, have }: { title: string; items: string[]; have: boolean }) {
  return (
    <div>
      <h3 className="text-muted-foreground text-xs font-medium">
        {title} <span className="tabular">({items.length})</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-subtle-foreground mt-1 text-[13px]">None</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li key={item}>
              <Badge tone={have ? "good" : "neutral"}>
                {have ? <Check aria-hidden /> : <X aria-hidden />}
                {item}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function QualificationList({ items, met }: { items: Qualification[]; met: boolean }) {
  if (items.length === 0) return <p className="text-subtle-foreground text-[13px]">None</p>;
  return (
    <ul className="flex flex-col gap-2 text-[13px]">
      {items.map((item) => (
        <li key={`${item.label}-${item.detail}`} className="flex items-start gap-2">
          {met ? (
            <Check className="text-good mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <X className="text-critical mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span>
            <span className="font-medium">{item.label}</span>
            <Badge className="ml-1.5">{item.level === "required" ? "Required" : "Preferred"}</Badge>
            <span className="text-muted-foreground block">{item.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** How the user's primary resume compares with this listing's stated requirements. */
export function MatchPanel({
  match,
  caution,
}: {
  match: ListingDetail["match"];
  /** Set when the posting itself is flagged or closed, so a high match is not read as "apply". */
  caution?: string | null;
}) {
  if (!match?.result) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Match with your resume</CardTitle>
            <CardDescription>
              {match
                ? "The stored match could not be read. It will be recalculated in the next research run."
                : "No match has been calculated. Upload a resume and set it as primary to compare it with this internship."}
            </CardDescription>
          </div>
        </CardHeader>
        {!match ? (
          <CardContent>
            <Button asChild>
              <Link href="/resumes">Open Resume Center</Link>
            </Button>
          </CardContent>
        ) : null}
      </Card>
    );
  }
  const { result } = match;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Match with your resume</CardTitle>
          <CardDescription>
            Compared with {match.resumeLabel ? `"${match.resumeLabel}"` : "your primary resume"} on{" "}
            {formatDate(match.computedAt)}. Missing preferred qualifications lower the score slightly but
            never rule you out.
          </CardDescription>
        </div>
        <div className="text-right">
          <span className="tabular text-2xl font-semibold">
            {match.score}
            <span className="text-muted-foreground text-sm font-normal">/100</span>
          </span>
          <Badge tone={VERDICT[result.verdict].tone} className="mt-1 block">
            {VERDICT[result.verdict].label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {caution ? (
          <p className="bg-warning-surface text-warning rounded-md px-3 py-2 text-[13px]" role="note">
            {caution}
          </p>
        ) : null}
        <p className="text-[13px]">{result.explanation}</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <SkillList title="Required skills you have" items={result.matchedRequiredSkills} have />
          <SkillList
            title="Required skills you are missing"
            items={result.missingRequiredSkills}
            have={false}
          />
          <SkillList title="Preferred skills you have" items={result.matchedPreferredSkills} have />
          <SkillList
            title="Preferred skills you are missing"
            items={result.missingPreferredSkills}
            have={false}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-muted-foreground mb-2 text-xs font-medium">Qualifications you meet</h3>
            <QualificationList items={result.qualificationsMet} met />
          </div>
          <div>
            <h3 className="text-muted-foreground mb-2 text-xs font-medium">
              Qualifications you do not meet yet
            </h3>
            <QualificationList items={result.qualificationsUnmet} met={false} />
          </div>
        </div>

        <div>
          <h3 className="text-muted-foreground mb-2 text-xs font-medium">Score calculation</h3>
          <ul className="flex flex-col gap-2">
            {result.components.map((component) => (
              <li
                key={component.key}
                className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-0.5 text-[13px] sm:grid-cols-[9rem_5.5rem_1fr]"
              >
                <span className="font-medium">{component.label}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular w-10 text-xs">
                    {Math.round(component.earned * 10) / 10}/{component.weight}
                  </span>
                  <Meter
                    value={component.earned}
                    max={component.weight}
                    label={`${component.label}: ${component.earned} of ${component.weight} points`}
                    className="w-10"
                  />
                </span>
                <span className="text-muted-foreground col-span-2 sm:col-span-1">
                  {component.explanation}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {result.recommendations.length > 0 ? (
          <div>
            <h3 className="text-muted-foreground mb-2 text-xs font-medium">How to improve your match</h3>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[13px]">
              {result.recommendations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-muted-foreground text-xs">
          A match score compares your resume with the stated requirements. It is not a prediction of whether
          you would be hired.
        </p>
      </CardContent>
    </Card>
  );
}
