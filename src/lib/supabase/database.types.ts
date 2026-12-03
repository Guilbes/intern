export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      application_events: {
        Row: {
          application_id: string
          created_at: string
          from_status: Database["public"]["Enums"]["application_status"] | null
          id: string
          kind: Database["public"]["Enums"]["application_event_kind"]
          notes: string | null
          scheduled_at: string | null
          title: string
          to_status: Database["public"]["Enums"]["application_status"] | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["application_status"] | null
          id?: string
          kind: Database["public"]["Enums"]["application_event_kind"]
          notes?: string | null
          scheduled_at?: string | null
          title: string
          to_status?: Database["public"]["Enums"]["application_status"] | null
          user_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["application_status"] | null
          id?: string
          kind?: Database["public"]["Enums"]["application_event_kind"]
          notes?: string | null
          scheduled_at?: string | null
          title?: string
          to_status?: Database["public"]["Enums"]["application_status"] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_events_application_id_fkey"
            columns: ["application_id"]
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          application_url: string | null
          applied_at: string | null
          company_name: string
          contact_email: string | null
          contact_name: string | null
          created_at: string
          deadline: string | null
          id: string
          listing_id: string | null
          notes: string | null
          resume_version_id: string | null
          status: Database["public"]["Enums"]["application_status"]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_url?: string | null
          applied_at?: string | null
          company_name: string
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          deadline?: string | null
          id?: string
          listing_id?: string | null
          notes?: string | null
          resume_version_id?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          application_url?: string | null
          applied_at?: string | null
          company_name?: string
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          deadline?: string | null
          id?: string
          listing_id?: string | null
          notes?: string | null
          resume_version_id?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_resume_version_id_fkey"
            columns: ["resume_version_id"]
            referencedRelation: "resume_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          ats_board_token: string | null
          ats_provider: Database["public"]["Enums"]["ats_provider"] | null
          careers_url: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          last_evidence_check_at: string | null
          last_researched_at: string | null
          name: string
          normalized_name: string
          source_error: string | null
          source_status: string
          updated_at: string
          website_domain: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          ats_board_token?: string | null
          ats_provider?: Database["public"]["Enums"]["ats_provider"] | null
          careers_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_evidence_check_at?: string | null
          last_researched_at?: string | null
          name: string
          normalized_name: string
          source_error?: string | null
          source_status?: string
          updated_at?: string
          website_domain?: string | null
          website_url?: string | null
        }
        Update: {
          ats_board_token?: string | null
          ats_provider?: Database["public"]["Enums"]["ats_provider"] | null
          careers_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_evidence_check_at?: string | null
          last_researched_at?: string | null
          name?: string
          normalized_name?: string
          source_error?: string | null
          source_status?: string
          updated_at?: string
          website_domain?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      dismissed_listings: {
        Row: {
          created_at: string
          listing_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dismissed_listings_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_evidence: {
        Row: {
          classification_method: string
          collected_at: string
          company_id: string
          confidence: Database["public"]["Enums"]["confidence_level"]
          created_at: string
          demonstrates: string
          evidence_type: Database["public"]["Enums"]["evidence_type"]
          id: string
          is_official_source: boolean
          link_checked_at: string | null
          link_ok: boolean | null
          listing_id: string | null
          published_at: string | null
          snippet: string | null
          source_name: string
          source_url: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          classification_method: string
          collected_at?: string
          company_id: string
          confidence: Database["public"]["Enums"]["confidence_level"]
          created_at?: string
          demonstrates: string
          evidence_type: Database["public"]["Enums"]["evidence_type"]
          id?: string
          is_official_source?: boolean
          link_checked_at?: string | null
          link_ok?: boolean | null
          listing_id?: string | null
          published_at?: string | null
          snippet?: string | null
          source_name: string
          source_url: string
          title?: string | null
        }
        Update: {
          classification_method?: string
          collected_at?: string
          company_id?: string
          confidence?: Database["public"]["Enums"]["confidence_level"]
          created_at?: string
          demonstrates?: string
          evidence_type?: Database["public"]["Enums"]["evidence_type"]
          id?: string
          is_official_source?: boolean
          link_checked_at?: string | null
          link_ok?: boolean | null
          listing_id?: string | null
          published_at?: string | null
          snippet?: string | null
          source_name?: string
          source_url?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hiring_evidence_company_id_fkey"
            columns: ["company_id"]
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hiring_evidence_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      internship_listings: {
        Row: {
          apply_url: string
          arrangement: Database["public"]["Enums"]["work_arrangement"]
          category: Database["public"]["Enums"]["internship_category"]
          closed_at: string | null
          company_id: string
          company_name: string
          compensation: string | null
          content_hash: string | null
          created_at: string
          deadline: string | null
          dedupe_key: string
          description: string
          external_id: string | null
          first_seen_at: string
          id: string
          last_seen_at: string
          last_verified_at: string | null
          location: string | null
          normalized_title: string
          official_url: string | null
          posted_at: string | null
          posted_at_source: string
          repost_count: number
          requirements: NonNullable<Json>
          requirements_method: string
          search: unknown
          source_name: string
          source_type: Database["public"]["Enums"]["source_type"]
          source_url: string
          status: Database["public"]["Enums"]["listing_status"]
          title: string
          updated_at: string
          verification_score: number
          verification_tier: Database["public"]["Enums"]["verification_tier"]
        }
        ComputedFields: never
        Insert: {
          apply_url: string
          arrangement?: Database["public"]["Enums"]["work_arrangement"]
          category: Database["public"]["Enums"]["internship_category"]
          closed_at?: string | null
          company_id: string
          company_name: string
          compensation?: string | null
          content_hash?: string | null
          created_at?: string
          deadline?: string | null
          dedupe_key: string
          description?: string
          external_id?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          last_verified_at?: string | null
          location?: string | null
          normalized_title: string
          official_url?: string | null
          posted_at?: string | null
          posted_at_source?: string
          repost_count?: number
          requirements?: NonNullable<Json>
          requirements_method?: string
          search?: never
          source_name: string
          source_type: Database["public"]["Enums"]["source_type"]
          source_url: string
          status?: Database["public"]["Enums"]["listing_status"]
          title: string
          updated_at?: string
          verification_score?: number
          verification_tier?: Database["public"]["Enums"]["verification_tier"]
        }
        Update: {
          apply_url?: string
          arrangement?: Database["public"]["Enums"]["work_arrangement"]
          category?: Database["public"]["Enums"]["internship_category"]
          closed_at?: string | null
          company_id?: string
          company_name?: string
          compensation?: string | null
          content_hash?: string | null
          created_at?: string
          deadline?: string | null
          dedupe_key?: string
          description?: string
          external_id?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          last_verified_at?: string | null
          location?: string | null
          normalized_title?: string
          official_url?: string | null
          posted_at?: string | null
          posted_at_source?: string
          repost_count?: number
          requirements?: NonNullable<Json>
          requirements_method?: string
          search?: never
          source_name?: string
          source_type?: Database["public"]["Enums"]["source_type"]
          source_url?: string
          status?: Database["public"]["Enums"]["listing_status"]
          title?: string
          updated_at?: string
          verification_score?: number
          verification_tier?: Database["public"]["Enums"]["verification_tier"]
        }
        Relationships: [
          {
            foreignKeyName: "internship_listings_company_id_fkey"
            columns: ["company_id"]
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          payload: NonNullable<Json>
          result: Json | null
          run_at: string
          run_id: string | null
          stage: number
          status: Database["public"]["Enums"]["job_status"]
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          result?: Json | null
          run_at?: string
          run_id?: string | null
          stage?: number
          status?: Database["public"]["Enums"]["job_status"]
          type: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          payload?: NonNullable<Json>
          result?: Json | null
          run_at?: string
          run_id?: string | null
          stage?: number
          status?: Database["public"]["Enums"]["job_status"]
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "research_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_goals: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          notes: string | null
          progress: number
          skill_id: string | null
          status: Database["public"]["Enums"]["goal_status"]
          target_date: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          progress?: number
          skill_id?: string | null
          status?: Database["public"]["Enums"]["goal_status"]
          target_date?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          progress?: number
          skill_id?: string | null
          status?: Database["public"]["Enums"]["goal_status"]
          target_date?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_goals_skill_id_fkey"
            columns: ["skill_id"]
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_skills: {
        Row: {
          level: Database["public"]["Enums"]["requirement_level"]
          listing_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          level: Database["public"]["Enums"]["requirement_level"]
          listing_id: string
          skill_id: string
        }
        Update: {
          level?: Database["public"]["Enums"]["requirement_level"]
          listing_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_skills_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_skills_skill_id_fkey"
            columns: ["skill_id"]
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_sources: {
        Row: {
          first_seen_at: string
          last_seen_at: string
          listing_id: string
          source_name: string
          source_type: Database["public"]["Enums"]["source_type"]
          source_url: string
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          last_seen_at?: string
          listing_id: string
          source_name: string
          source_type: Database["public"]["Enums"]["source_type"]
          source_url: string
        }
        Update: {
          first_seen_at?: string
          last_seen_at?: string
          listing_id?: string
          source_name?: string
          source_type?: Database["public"]["Enums"]["source_type"]
          source_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_sources_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key: string
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          career_goal: string | null
          created_at: string
          degree_level: string | null
          email_notifications: boolean
          full_name: string | null
          graduation_date: string | null
          id: string
          location: string | null
          major: string | null
          muted_notification_types: Database["public"]["Enums"]["notification_type"][]
          preferred_arrangements: Database["public"]["Enums"]["work_arrangement"][]
          preferred_categories: Database["public"]["Enums"]["internship_category"][]
          preferred_locations: string[]
          school: string | null
          strong_match_threshold: number
          updated_at: string
          weekly_research_enabled: boolean
          work_authorization: string | null
        }
        ComputedFields: never
        Insert: {
          career_goal?: string | null
          created_at?: string
          degree_level?: string | null
          email_notifications?: boolean
          full_name?: string | null
          graduation_date?: string | null
          id: string
          location?: string | null
          major?: string | null
          muted_notification_types?: Database["public"]["Enums"]["notification_type"][]
          preferred_arrangements?: Database["public"]["Enums"]["work_arrangement"][]
          preferred_categories?: Database["public"]["Enums"]["internship_category"][]
          preferred_locations?: string[]
          school?: string | null
          strong_match_threshold?: number
          updated_at?: string
          weekly_research_enabled?: boolean
          work_authorization?: string | null
        }
        Update: {
          career_goal?: string | null
          created_at?: string
          degree_level?: string | null
          email_notifications?: boolean
          full_name?: string | null
          graduation_date?: string | null
          id?: string
          location?: string | null
          major?: string | null
          muted_notification_types?: Database["public"]["Enums"]["notification_type"][]
          preferred_arrangements?: Database["public"]["Enums"]["work_arrangement"][]
          preferred_categories?: Database["public"]["Enums"]["internship_category"][]
          preferred_locations?: string[]
          school?: string | null
          strong_match_threshold?: number
          updated_at?: string
          weekly_research_enabled?: boolean
          work_authorization?: string | null
        }
        Relationships: []
      }
      progress_snapshots: {
        Row: {
          applications_submitted: number
          average_match_score: number | null
          certifications_earned: number
          goals_completed: number
          qualified_listings: number
          skills_completed: number
          skills_learning: number
          updated_at: string
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          applications_submitted?: number
          average_match_score?: number | null
          certifications_earned?: number
          goals_completed?: number
          qualified_listings?: number
          skills_completed?: number
          skills_learning?: number
          updated_at?: string
          user_id: string
          week_start: string
        }
        Update: {
          applications_submitted?: number
          average_match_score?: number | null
          certifications_earned?: number
          goals_completed?: number
          qualified_listings?: number
          skills_completed?: number
          skills_learning?: number
          updated_at?: string
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      research_run_events: {
        Row: {
          created_at: string
          data: Json | null
          id: number
          level: string
          message: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: Json | null
          id?: never
          level?: string
          message: string
          run_id: string
        }
        Update: {
          created_at?: string
          data?: Json | null
          id?: never
          level?: string
          message?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_run_events_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "research_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      research_runs: {
        Row: {
          categories: Database["public"]["Enums"]["internship_category"][]
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          started_at: string | null
          stats: NonNullable<Json>
          status: Database["public"]["Enums"]["run_status"]
          trigger: Database["public"]["Enums"]["run_trigger"]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          categories?: Database["public"]["Enums"]["internship_category"][]
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          started_at?: string | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["run_status"]
          trigger: Database["public"]["Enums"]["run_trigger"]
          user_id?: string | null
        }
        Update: {
          categories?: Database["public"]["Enums"]["internship_category"][]
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          started_at?: string | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["run_status"]
          trigger?: Database["public"]["Enums"]["run_trigger"]
          user_id?: string | null
        }
        Relationships: []
      }
      resume_matches: {
        Row: {
          computed_at: string
          id: string
          listing_id: string
          required_coverage: number | null
          result: NonNullable<Json>
          resume_version_id: string
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          id?: string
          listing_id: string
          required_coverage?: number | null
          result: NonNullable<Json>
          resume_version_id: string
          score: number
          user_id: string
        }
        Update: {
          computed_at?: string
          id?: string
          listing_id?: string
          required_coverage?: number | null
          result?: NonNullable<Json>
          resume_version_id?: string
          score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "resume_matches_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resume_matches_resume_version_id_fkey"
            columns: ["resume_version_id"]
            referencedRelation: "resume_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_skills: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          normalized_name: string
          resume_version_id: string
          skill_id: string | null
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          normalized_name: string
          resume_version_id: string
          skill_id?: string | null
          source?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          normalized_name?: string
          resume_version_id?: string
          skill_id?: string | null
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "resume_skills_resume_version_id_fkey"
            columns: ["resume_version_id"]
            referencedRelation: "resume_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resume_skills_skill_id_fkey"
            columns: ["skill_id"]
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_versions: {
        Row: {
          ai_extraction: Json | null
          analysis: Json | null
          created_at: string
          extraction_method: string | null
          file_size: number
          id: string
          is_primary: boolean
          label: string
          mime_type: string
          original_filename: string
          parse_error: string | null
          parse_status: Database["public"]["Enums"]["parse_status"]
          profile: Json | null
          raw_text: string | null
          resume_id: string
          sha256: string
          storage_path: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_extraction?: Json | null
          analysis?: Json | null
          created_at?: string
          extraction_method?: string | null
          file_size: number
          id?: string
          is_primary?: boolean
          label: string
          mime_type: string
          original_filename: string
          parse_error?: string | null
          parse_status?: Database["public"]["Enums"]["parse_status"]
          profile?: Json | null
          raw_text?: string | null
          resume_id: string
          sha256: string
          storage_path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_extraction?: Json | null
          analysis?: Json | null
          created_at?: string
          extraction_method?: string | null
          file_size?: number
          id?: string
          is_primary?: boolean
          label?: string
          mime_type?: string
          original_filename?: string
          parse_error?: string | null
          parse_status?: Database["public"]["Enums"]["parse_status"]
          profile?: Json | null
          raw_text?: string | null
          resume_id?: string
          sha256?: string
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "resume_versions_resume_id_fkey"
            columns: ["resume_id"]
            referencedRelation: "resumes"
            referencedColumns: ["id"]
          },
        ]
      }
      resumes: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      skills: {
        Row: {
          aliases: string[]
          category: Database["public"]["Enums"]["skill_category"]
          created_at: string
          difficulty: Database["public"]["Enums"]["skill_difficulty"]
          id: string
          name: string
          resources: NonNullable<Json>
          slug: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          category: Database["public"]["Enums"]["skill_category"]
          created_at?: string
          difficulty?: Database["public"]["Enums"]["skill_difficulty"]
          id?: string
          name: string
          resources?: NonNullable<Json>
          slug: string
        }
        Update: {
          aliases?: string[]
          category?: Database["public"]["Enums"]["skill_category"]
          created_at?: string
          difficulty?: Database["public"]["Enums"]["skill_difficulty"]
          id?: string
          name?: string
          resources?: NonNullable<Json>
          slug?: string
        }
        Relationships: []
      }
      user_certifications: {
        Row: {
          created_at: string
          credential_url: string | null
          earned_at: string | null
          id: string
          issuer: string | null
          name: string
          status: Database["public"]["Enums"]["certification_status"]
          target_date: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credential_url?: string | null
          earned_at?: string | null
          id?: string
          issuer?: string | null
          name: string
          status?: Database["public"]["Enums"]["certification_status"]
          target_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_url?: string | null
          earned_at?: string | null
          id?: string
          issuer?: string | null
          name?: string
          status?: Database["public"]["Enums"]["certification_status"]
          target_date?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_company_watchlist: {
        Row: {
          company_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_company_watchlist_company_id_fkey"
            columns: ["company_id"]
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_skill_progress: {
        Row: {
          completed_at: string | null
          linked_projects: NonNullable<Json>
          notes: string | null
          proficiency: number
          skill_id: string
          started_at: string | null
          status: Database["public"]["Enums"]["skill_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          linked_projects?: NonNullable<Json>
          notes?: string | null
          proficiency?: number
          skill_id: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["skill_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          linked_projects?: NonNullable<Json>
          notes?: string | null
          proficiency?: number
          skill_id?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["skill_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_skill_progress_skill_id_fkey"
            columns: ["skill_id"]
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_checks: {
        Row: {
          application_status: Database["public"]["Enums"]["open_status"]
          checked_at: string
          evidence_counts: NonNullable<Json>
          final_url: string | null
          http_status: number | null
          id: string
          in_live_feed: boolean | null
          link_status: Database["public"]["Enums"]["link_status"]
          listing_id: string
          on_official_site: boolean | null
          posted_at: string | null
          posting_age_days: number | null
          repost_count: number
          run_id: string | null
          score: number
          score_breakdown: NonNullable<Json>
          suspicious_flags: NonNullable<Json>
          tier: Database["public"]["Enums"]["verification_tier"]
        }
        ComputedFields: never
        Insert: {
          application_status: Database["public"]["Enums"]["open_status"]
          checked_at?: string
          evidence_counts?: NonNullable<Json>
          final_url?: string | null
          http_status?: number | null
          id?: string
          in_live_feed?: boolean | null
          link_status: Database["public"]["Enums"]["link_status"]
          listing_id: string
          on_official_site?: boolean | null
          posted_at?: string | null
          posting_age_days?: number | null
          repost_count?: number
          run_id?: string | null
          score: number
          score_breakdown: NonNullable<Json>
          suspicious_flags?: NonNullable<Json>
          tier: Database["public"]["Enums"]["verification_tier"]
        }
        Update: {
          application_status?: Database["public"]["Enums"]["open_status"]
          checked_at?: string
          evidence_counts?: NonNullable<Json>
          final_url?: string | null
          http_status?: number | null
          id?: string
          in_live_feed?: boolean | null
          link_status?: Database["public"]["Enums"]["link_status"]
          listing_id?: string
          on_official_site?: boolean | null
          posted_at?: string | null
          posting_age_days?: number | null
          repost_count?: number
          run_id?: string | null
          score?: number
          score_breakdown?: NonNullable<Json>
          suspicious_flags?: NonNullable<Json>
          tier?: Database["public"]["Enums"]["verification_tier"]
        }
        Relationships: [
          {
            foreignKeyName: "verification_checks_listing_id_fkey"
            columns: ["listing_id"]
            referencedRelation: "internship_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_checks_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "research_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_reports: {
        Row: {
          generated_at: string
          id: string
          report: NonNullable<Json>
          run_id: string | null
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          id?: string
          report: NonNullable<Json>
          run_id?: string | null
          user_id: string
          week_start: string
        }
        Update: {
          generated_at?: string
          id?: string
          report?: NonNullable<Json>
          run_id?: string | null
          user_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_reports_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "research_runs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      claim_next_job: {
        Args: { p_lock_timeout_seconds?: number }
        Returns: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          payload: NonNullable<Json>
          result: Json | null
          run_at: string
          run_id: string | null
          stage: number
          status: Database["public"]["Enums"]["job_status"]
          type: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_skill_demand: {
        Args: {
          p_categories?: Database["public"]["Enums"]["internship_category"][]
        }
        Returns: {
          listing_count: number
          preferred_count: number
          required_count: number
          skill_id: string
        }[]
      }
      purge_expired_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      set_primary_resume_version: {
        Args: { p_version_id: string }
        Returns: undefined
      }
    }
    Enums: {
      application_event_kind:
        | "status_change"
        | "interview"
        | "follow_up"
        | "note"
      application_status:
        | "interested"
        | "saved"
        | "planning_to_apply"
        | "applied"
        | "assessment"
        | "interview"
        | "rejected"
        | "accepted"
      ats_provider: "greenhouse" | "lever" | "ashby"
      certification_status: "planned" | "in_progress" | "earned"
      confidence_level: "high" | "medium" | "low"
      evidence_type:
        | "intern_welcome_announcement"
        | "university_recruiting"
        | "employee_profile_update"
        | "internship_program_page"
        | "hiring_update"
        | "archived_posting_history"
        | "active_official_postings"
      goal_status: "active" | "completed" | "abandoned"
      internship_category:
        | "help_desk"
        | "it_support"
        | "technical_support"
        | "cybersecurity"
        | "information_technology"
        | "computer_science"
        | "it_risk_management"
        | "grc"
        | "security_analyst"
        | "systems_administration"
        | "network_administration"
      job_status: "queued" | "running" | "succeeded" | "failed"
      link_status:
        | "working"
        | "broken"
        | "redirected_generic"
        | "blocked"
        | "unchecked"
      listing_status: "active" | "closed" | "expired" | "unreachable"
      notification_type:
        | "new_internships"
        | "strong_match"
        | "deadline"
        | "verification_change"
        | "listing_expired"
        | "goal_completed"
        | "weekly_report"
        | "research_finished"
      open_status: "open" | "closed" | "unknown"
      parse_status: "pending" | "parsed" | "failed"
      requirement_level: "required" | "preferred"
      run_status: "queued" | "running" | "succeeded" | "partial" | "failed"
      run_trigger: "manual" | "scheduled"
      skill_category:
        | "help_desk_it_support"
        | "networking"
        | "cybersecurity"
        | "operating_systems"
        | "programming"
        | "cloud_computing"
        | "risk_grc"
        | "professional"
      skill_difficulty: "beginner" | "intermediate" | "advanced"
      skill_status: "not_started" | "learning" | "completed"
      source_type:
        | "company_ats"
        | "company_site"
        | "government_board"
        | "university_board"
        | "job_board"
        | "search_result"
      verification_tier:
        | "verified_recent_hire"
        | "verified_active_posting"
        | "recruiting_activity"
        | "unconfirmed"
        | "stale_or_suspicious"
      work_arrangement: "remote" | "hybrid" | "onsite" | "unknown"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      application_event_kind: [
        "status_change",
        "interview",
        "follow_up",
        "note",
      ],
      application_status: [
        "interested",
        "saved",
        "planning_to_apply",
        "applied",
        "assessment",
        "interview",
        "rejected",
        "accepted",
      ],
      ats_provider: ["greenhouse", "lever", "ashby"],
      certification_status: ["planned", "in_progress", "earned"],
      confidence_level: ["high", "medium", "low"],
      evidence_type: [
        "intern_welcome_announcement",
        "university_recruiting",
        "employee_profile_update",
        "internship_program_page",
        "hiring_update",
        "archived_posting_history",
        "active_official_postings",
      ],
      goal_status: ["active", "completed", "abandoned"],
      internship_category: [
        "help_desk",
        "it_support",
        "technical_support",
        "cybersecurity",
        "information_technology",
        "computer_science",
        "it_risk_management",
        "grc",
        "security_analyst",
        "systems_administration",
        "network_administration",
      ],
      job_status: ["queued", "running", "succeeded", "failed"],
      link_status: [
        "working",
        "broken",
        "redirected_generic",
        "blocked",
        "unchecked",
      ],
      listing_status: ["active", "closed", "expired", "unreachable"],
      notification_type: [
        "new_internships",
        "strong_match",
        "deadline",
        "verification_change",
        "listing_expired",
        "goal_completed",
        "weekly_report",
        "research_finished",
      ],
      open_status: ["open", "closed", "unknown"],
      parse_status: ["pending", "parsed", "failed"],
      requirement_level: ["required", "preferred"],
      run_status: ["queued", "running", "succeeded", "partial", "failed"],
      run_trigger: ["manual", "scheduled"],
      skill_category: [
        "help_desk_it_support",
        "networking",
        "cybersecurity",
        "operating_systems",
        "programming",
        "cloud_computing",
        "risk_grc",
        "professional",
      ],
      skill_difficulty: ["beginner", "intermediate", "advanced"],
      skill_status: ["not_started", "learning", "completed"],
      source_type: [
        "company_ats",
        "company_site",
        "government_board",
        "university_board",
        "job_board",
        "search_result",
      ],
      verification_tier: [
        "verified_recent_hire",
        "verified_active_posting",
        "recruiting_activity",
        "unconfirmed",
        "stale_or_suspicious",
      ],
      work_arrangement: ["remote", "hybrid", "onsite", "unknown"],
    },
  },
} as const
