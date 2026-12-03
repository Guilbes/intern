import { CircleCheck, CircleSlash } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  DeleteAccount,
  FollowedCompanies,
  NotificationSettingsForm,
  PreferencesForm,
  ProfileForm,
  type FollowedCompany,
} from "@/components/settings/settings-forms";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { integrationStatus } from "@/lib/env";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Settings" };

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default async function SettingsPage() {
  const { supabase, user } = await requireSession();
  const [profileResult, watchlistResult] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("user_company_watchlist")
      .select(
        "created_at, companies!inner(id, name, careers_url, source_status, source_error, last_researched_at)",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
  ]);
  if (profileResult.error) throw new Error(`Could not load settings: ${profileResult.error.message}`);
  if (watchlistResult.error)
    throw new Error(`Could not load followed companies: ${watchlistResult.error.message}`);
  const profile = profileResult.data;
  if (!profile) throw new Error("Your profile could not be found. Sign out and back in, then try again.");

  const companyIds = (watchlistResult.data ?? []).map((row) => row.companies.id);
  const listingCounts = new Map<string, number>();
  if (companyIds.length > 0) {
    const { data: listings, error } = await supabase
      .from("internship_listings")
      .select("company_id")
      .in("company_id", companyIds)
      .eq("status", "active");
    if (error) throw new Error(`Could not load followed companies: ${error.message}`);
    for (const listing of listings ?? [])
      listingCounts.set(listing.company_id, (listingCounts.get(listing.company_id) ?? 0) + 1);
  }
  const companies: FollowedCompany[] = (watchlistResult.data ?? []).map(({ companies: company }) => ({
    id: company.id,
    name: company.name,
    careersUrl: company.careers_url,
    sourceStatus: company.source_status,
    sourceError: company.source_error,
    lastResearchedAt: company.last_researched_at,
    activeListings: listingCounts.get(company.id) ?? 0,
  }));

  const integrations = integrationStatus();
  const integrationRows = [
    {
      name: "OpenAI",
      configured: integrations.openai,
      on: "Resume extraction, requirement extraction, free-form assistant questions and application drafts use the AI model.",
      off: "Resume and requirement extraction use the built-in rule-based parsers. Free-form assistant questions and application drafts are unavailable; built-in assistant questions still work.",
    },
    {
      name: `Web search (${integrations.searchProvider === "brave" ? "Brave" : "Tavily"})`,
      configured: integrations.webSearch,
      on: "Research runs search job boards and the web for new postings and for hiring evidence.",
      off: "Research runs only read official company job boards (and USAJOBS if configured). No job-board discovery or external hiring-evidence search is performed, and listings say that evidence is unavailable.",
    },
    {
      name: "USAJOBS",
      configured: integrations.usajobs,
      on: "Federal government internships are read from the official USAJOBS API.",
      off: "Government listings are not searched.",
    },
    {
      name: "Email (Resend)",
      configured: integrations.email,
      on: "Notification summaries can be emailed to users who turn that on.",
      off: "No emails are sent. Notifications are in-app only.",
    },
  ];

  return (
    <>
      <PageHeader title="Settings" description={`Signed in as ${user.email ?? "your account"}.`} />
      <div className="flex max-w-4xl flex-col gap-4">
        <Section
          id="profile"
          title="Profile"
          description="Used together with your resume to judge education, graduation-date and location requirements in postings."
        >
          <ProfileForm
            initial={{
              fullName: profile.full_name ?? "",
              school: profile.school ?? "",
              major: profile.major ?? "",
              degreeLevel: profile.degree_level as "bachelor" | null,
              graduationDate: profile.graduation_date,
              location: profile.location ?? "",
              workAuthorization: profile.work_authorization as "us_citizen" | null,
              careerGoal: profile.career_goal ?? "",
            }}
          />
        </Section>
        <Section
          id="preferences"
          title="Search preferences"
          description="What you are looking for. These scope your dashboard, roadmap, matches and weekly report."
        >
          <PreferencesForm
            initial={{
              categories: profile.preferred_categories,
              arrangements: profile.preferred_arrangements,
              locations: profile.preferred_locations,
              strongMatchThreshold: profile.strong_match_threshold,
            }}
          />
        </Section>
        <Section
          id="notifications"
          title="Notifications and weekly research"
          description="Choose what you are told about and whether the weekly run includes you."
        >
          <NotificationSettingsForm
            initial={{
              emailNotifications: profile.email_notifications,
              weeklyResearchEnabled: profile.weekly_research_enabled,
              mutedTypes: profile.muted_notification_types,
            }}
            emailConfigured={integrations.email}
          />
        </Section>
        <Section
          id="companies"
          title="Followed companies"
          description="Companies whose official job boards you want checked first. Only boards the app can read directly are accepted."
        >
          <FollowedCompanies companies={companies} />
        </Section>
        <Section
          id="integrations"
          title="Integrations"
          description="External services this server is configured to use. Keys are set by whoever deploys the app, as environment variables, and are never shown here."
        >
          <ul className="divide-border divide-y">
            {integrationRows.map((row) => (
              <li key={row.name} className="flex items-start gap-3 py-2.5">
                {row.configured ? (
                  <CircleCheck className="text-good mt-0.5 size-4 shrink-0" aria-hidden />
                ) : (
                  <CircleSlash className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                )}
                <div className="min-w-0 text-[13px]">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {row.name}
                    <Badge tone={row.configured ? "good" : "neutral"}>
                      {row.configured ? "Configured" : "Not configured"}
                    </Badge>
                  </p>
                  <p className="text-muted-foreground mt-0.5">{row.configured ? row.on : row.off}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
        <Section
          id="account"
          title="Account"
          description="Change your password or permanently delete your account and everything stored in it."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/forgot-password" className="text-accent text-[13px] hover:underline">
              Send a password reset link
            </Link>
            <DeleteAccount />
          </div>
        </Section>
      </div>
    </>
  );
}
