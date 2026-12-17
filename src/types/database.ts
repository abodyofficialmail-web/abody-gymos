export type UserRole = "admin" | "trainer" | "member";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; role: UserRole; full_name: string | null; created_at: string; updated_at: string };
        Insert: { id: string; role?: UserRole; full_name?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; role?: UserRole; full_name?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      stores: {
        Row: {
          id: string;
          name: string;
          timezone: string | null;
          booking_cutoff_prev_day_time?: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          timezone?: string | null;
          booking_cutoff_prev_day_time?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          timezone?: string | null;
          booking_cutoff_prev_day_time?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      members: {
        Row: {
          id: string;
          user_id?: string | null;
          store_id?: string | null;
          display_name?: string | null;
          member_code: string;
          name: string | null;
          email?: string | null;
          phone?: string | null;
          needs_review?: boolean;
          line_user_id: string | null;
          line_channel_key?: string | null;
          is_active: boolean;
          reservation_reminder_line_enabled?: boolean;
          plan?: "4" | "8" | "unlimited" | null;
          membership_plan?: "unlimited_30" | "session_60" | "monthly_4" | "monthly_8" | "monthly_10" | "monthly_20" | "ticket" | "this_month_10" | null;
          bonus_ticket_koma?: number;
          booking_stop_proposed?: boolean;
          weight_reminder_line_enabled?: boolean;
          lab_visit_goal?: number | null;
          trainer_visibility_pass_status?: string;
          trainer_visibility_stripe_customer_id?: string | null;
          trainer_visibility_stripe_subscription_id?: string | null;
          trainer_visibility_pass_current_period_end?: string | null;
          trainer_visibility_pass_email?: string | null;
          trainer_visibility_pass_activated_at?: string | null;
          meal_personal_pass_status?: string;
          meal_personal_stripe_customer_id?: string | null;
          meal_personal_stripe_subscription_id?: string | null;
          meal_personal_pass_current_period_end?: string | null;
          meal_personal_pass_email?: string | null;
          meal_personal_pass_activated_at?: string | null;
          membership_status?: "active" | "hiatus" | "withdrawn";
          withdrawn_at?: string | null;
          withdrawn_trainer_id?: string | null;
          hiatus_start_at?: string | null;
          hiatus_end_at?: string | null;
          joined_at?: string | null;
          min_commitment_months?: number | null;
          has_enrollment_fee?: boolean | null;
          enrollment_campaign?: string | null;
          referrer_member_id?: string | null;
          has_changing_clothes_plan?: boolean | null;
          has_meal_personal?: boolean | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          store_id?: string | null;
          display_name?: string | null;
          member_code: string;
          name?: string | null;
          email?: string | null;
          phone?: string | null;
          needs_review?: boolean;
          line_user_id?: string | null;
          line_channel_key?: string | null;
          is_active?: boolean;
          reservation_reminder_line_enabled?: boolean;
          plan?: "4" | "8" | "unlimited" | null;
          membership_plan?: "unlimited_30" | "session_60" | "monthly_4" | "monthly_8" | "monthly_10" | "monthly_20" | "ticket" | "this_month_10" | null;
          bonus_ticket_koma?: number;
          booking_stop_proposed?: boolean;
          weight_reminder_line_enabled?: boolean;
          lab_visit_goal?: number | null;
          trainer_visibility_pass_status?: string;
          trainer_visibility_stripe_customer_id?: string | null;
          trainer_visibility_stripe_subscription_id?: string | null;
          trainer_visibility_pass_current_period_end?: string | null;
          trainer_visibility_pass_email?: string | null;
          trainer_visibility_pass_activated_at?: string | null;
          meal_personal_pass_status?: string;
          meal_personal_stripe_customer_id?: string | null;
          meal_personal_stripe_subscription_id?: string | null;
          meal_personal_pass_current_period_end?: string | null;
          meal_personal_pass_email?: string | null;
          meal_personal_pass_activated_at?: string | null;
          membership_status?: "active" | "hiatus" | "withdrawn";
          withdrawn_at?: string | null;
          withdrawn_trainer_id?: string | null;
          hiatus_start_at?: string | null;
          hiatus_end_at?: string | null;
          joined_at?: string | null;
          min_commitment_months?: number | null;
          has_enrollment_fee?: boolean | null;
          enrollment_campaign?: string | null;
          referrer_member_id?: string | null;
          has_changing_clothes_plan?: boolean | null;
          has_meal_personal?: boolean | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          store_id?: string | null;
          display_name?: string | null;
          member_code?: string;
          name?: string | null;
          email?: string | null;
          phone?: string | null;
          needs_review?: boolean;
          line_user_id?: string | null;
          line_channel_key?: string | null;
          is_active?: boolean;
          reservation_reminder_line_enabled?: boolean;
          plan?: "4" | "8" | "unlimited" | null;
          membership_plan?: "unlimited_30" | "session_60" | "monthly_4" | "monthly_8" | "monthly_10" | "monthly_20" | "ticket" | "this_month_10" | null;
          bonus_ticket_koma?: number;
          booking_stop_proposed?: boolean;
          weight_reminder_line_enabled?: boolean;
          lab_visit_goal?: number | null;
          trainer_visibility_pass_status?: string;
          trainer_visibility_stripe_customer_id?: string | null;
          trainer_visibility_stripe_subscription_id?: string | null;
          trainer_visibility_pass_current_period_end?: string | null;
          trainer_visibility_pass_email?: string | null;
          trainer_visibility_pass_activated_at?: string | null;
          meal_personal_pass_status?: string;
          meal_personal_stripe_customer_id?: string | null;
          meal_personal_stripe_subscription_id?: string | null;
          meal_personal_pass_current_period_end?: string | null;
          meal_personal_pass_email?: string | null;
          meal_personal_pass_activated_at?: string | null;
          membership_status?: "active" | "hiatus" | "withdrawn";
          withdrawn_at?: string | null;
          withdrawn_trainer_id?: string | null;
          hiatus_start_at?: string | null;
          hiatus_end_at?: string | null;
          joined_at?: string | null;
          min_commitment_months?: number | null;
          has_enrollment_fee?: boolean | null;
          enrollment_campaign?: string | null;
          referrer_member_id?: string | null;
          has_changing_clothes_plan?: boolean | null;
          has_meal_personal?: boolean | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      line_channel_default_stores: {
        Row: {
          line_destination_id: string;
          default_store_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          line_destination_id: string;
          default_store_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          line_destination_id?: string;
          default_store_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      line_sessions: {
        Row: {
          user_id: string;
          status: "idle" | "confirm";
          temp_member_id: string | null;
          temp_member_code: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          status: "idle" | "confirm";
          temp_member_id?: string | null;
          temp_member_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          status?: "idle" | "confirm";
          temp_member_id?: string | null;
          temp_member_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      client_notes: {
        Row: {
          id: string;
          member_id: string;
          store_id: string;
          trainer_id: string;
          date: string;
          content: string;
          note_kind?: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          store_id: string;
          trainer_id: string;
          date: string;
          content: string;
          note_kind?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          store_id?: string;
          trainer_id?: string;
          date?: string;
          content?: string;
          note_kind?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      member_body_photo_sets: {
        Row: {
          id: string;
          member_id: string;
          photo_date: string;
          front_path: string | null;
          back_path: string | null;
          side_left_path: string | null;
          side_right_path: string | null;
          uploaded_by_trainer_id: string | null;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          photo_date: string;
          front_path?: string | null;
          back_path?: string | null;
          side_left_path?: string | null;
          side_right_path?: string | null;
          uploaded_by_trainer_id?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          photo_date?: string;
          front_path?: string | null;
          back_path?: string | null;
          side_left_path?: string | null;
          side_right_path?: string | null;
          uploaded_by_trainer_id?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      trainer_shifts: {
        Row: {
          id: string;
          trainer_id: string;
          store_id: string;
          shift_date: string;
          start_local: string;
          end_local: string;
          break_minutes: number;
          status: string;
          is_break: boolean;
          booking_visibility?: "public" | "invite";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          store_id: string;
          shift_date: string;
          start_local: string;
          end_local: string;
          break_minutes?: number;
          status: string;
          is_break?: boolean;
          booking_visibility?: "public" | "invite";
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          store_id?: string;
          shift_date?: string;
          start_local?: string;
          end_local?: string;
          break_minutes?: number;
          status?: string;
          is_break?: boolean;
          booking_visibility?: "public" | "invite";
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      shift_booking_invites: {
        Row: {
          id: string;
          token: string;
          member_id: string;
          shift_id: string;
          store_id: string;
          trainer_id: string | null;
          slot_minutes: number;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          token?: string;
          member_id: string;
          shift_id: string;
          store_id: string;
          trainer_id?: string | null;
          slot_minutes?: number;
          expires_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          token?: string;
          member_id?: string;
          shift_id?: string;
          store_id?: string;
          trainer_id?: string | null;
          slot_minutes?: number;
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      trainer_transport_costs: {
        Row: { id: string; trainer_id: string | null; store_id: string | null; cost: number; };
        Insert: { id?: string; trainer_id?: string | null; store_id?: string | null; cost?: number; };
        Update: { id?: string; trainer_id?: string | null; store_id?: string | null; cost?: number; };
        Relationships: [];
      };
      trainer_expenses: {
        Row: { id: string; trainer_id: string | null; title: string; amount: number; type: "monthly" | "daily"; applied_month: string | null; receipt_path: string | null; };
        Insert: { id?: string; trainer_id?: string | null; title?: string; amount?: number; type?: "monthly" | "daily"; applied_month?: string | null; receipt_path?: string | null; };
        Update: { id?: string; trainer_id?: string | null; title?: string; amount?: number; type?: "monthly" | "daily"; applied_month?: string | null; receipt_path?: string | null; };
        Relationships: [];
      };
      trainer_shift_breaks: {
        Row: { id: string; shift_id: string; start_time: string; end_time: string; created_at: string };
        Insert: { id?: string; shift_id: string; start_time: string; end_time: string; created_at?: string };
        Update: { id?: string; shift_id?: string; start_time?: string; end_time?: string; created_at?: string };
        Relationships: [];
      };
      trainer_events: {
        Row: {
          id: string;
          store_id: string;
          trainer_id: string;
          event_date: string;
          start_local: string;
          end_local: string;
          title: string;
          notes: string | null;
          block_booking: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          trainer_id: string;
          event_date: string;
          start_local: string;
          end_local: string;
          title?: string;
          notes?: string | null;
          block_booking?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          trainer_id?: string;
          event_date?: string;
          start_local?: string;
          end_local?: string;
          title?: string;
          notes?: string | null;
          block_booking?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      trainer_event_reminder_dispatches: {
        Row: { event_id: string; kind: "60min" | "10min"; sent_at: string };
        Insert: { event_id: string; kind: "60min" | "10min"; sent_at?: string };
        Update: { event_id?: string; kind?: "60min" | "10min"; sent_at?: string };
        Relationships: [];
      };
      reservation_line_reminder_dispatches: {
        Row: {
          id: string;
          reservation_id: string;
          kind: "60m_reminder" | "60m_pre_session_survey";
          sent_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          reservation_id: string;
          kind: "60m_reminder" | "60m_pre_session_survey";
          sent_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          reservation_id?: string;
          kind?: "60m_reminder" | "60m_pre_session_survey";
          sent_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      session_end_next_booking_dispatches: {
        Row: {
          id: string;
          reservation_id: string;
          sent_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          reservation_id: string;
          sent_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          reservation_id?: string;
          sent_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      goal_hearing_invites: {
        Row: {
          id: string;
          member_id: string;
          store_id: string | null;
          expires_at: string;
          line_sent_at: string | null;
          responded_at: string | null;
          client_note_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          store_id?: string | null;
          expires_at: string;
          line_sent_at?: string | null;
          responded_at?: string | null;
          client_note_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          store_id?: string | null;
          expires_at?: string;
          line_sent_at?: string | null;
          responded_at?: string | null;
          client_note_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      goal_hearing_responses: {
        Row: {
          id: string;
          invite_id: string | null;
          member_id: string;
          store_id: string | null;
          client_note_id: string | null;
          primary_goal: string;
          secondary_goal: string | null;
          tertiary_goal: string | null;
          focus_areas: string[];
          weight_direction: string | null;
          current_weight_kg: number | null;
          target_weight_kg: number | null;
          current_body_fat_pct: number | null;
          target_body_fat_pct: number | null;
          current_waist_cm: number | null;
          target_waist_cm: number | null;
          numeric_goals_undecided: boolean;
          deadline_type: string;
          deadline_date: string | null;
          goal_reason: string | null;
          goal_reason_other: string | null;
          sex: "female" | "male";
          birth_date: string | null;
          age_years: number | null;
          height_cm: number;
          weight_unknown: boolean;
          activity_level: string;
          ideal_frequency: string;
          preferred_slots: string[];
          sleep_hours: string;
          challenges: string[];
          meal_change: string | null;
          pain_areas: string[];
          training_styles: string[];
          medical_restrictions: string | null;
          free_comment: string | null;
          goal_photo_paths: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          invite_id?: string | null;
          member_id: string;
          store_id?: string | null;
          client_note_id?: string | null;
          primary_goal: string;
          secondary_goal?: string | null;
          tertiary_goal?: string | null;
          focus_areas?: string[];
          weight_direction?: string | null;
          current_weight_kg?: number | null;
          target_weight_kg?: number | null;
          current_body_fat_pct?: number | null;
          target_body_fat_pct?: number | null;
          current_waist_cm?: number | null;
          target_waist_cm?: number | null;
          numeric_goals_undecided?: boolean;
          deadline_type: string;
          deadline_date?: string | null;
          goal_reason?: string | null;
          goal_reason_other?: string | null;
          sex: "female" | "male";
          birth_date?: string | null;
          age_years?: number | null;
          height_cm: number;
          weight_unknown?: boolean;
          activity_level: string;
          ideal_frequency: string;
          preferred_slots?: string[];
          sleep_hours: string;
          challenges?: string[];
          meal_change?: string | null;
          pain_areas?: string[];
          training_styles?: string[];
          medical_restrictions?: string | null;
          free_comment?: string | null;
          goal_photo_paths?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          invite_id?: string | null;
          member_id?: string;
          store_id?: string | null;
          client_note_id?: string | null;
          primary_goal?: string;
          secondary_goal?: string | null;
          tertiary_goal?: string | null;
          focus_areas?: string[];
          weight_direction?: string | null;
          current_weight_kg?: number | null;
          target_weight_kg?: number | null;
          current_body_fat_pct?: number | null;
          target_body_fat_pct?: number | null;
          current_waist_cm?: number | null;
          target_waist_cm?: number | null;
          numeric_goals_undecided?: boolean;
          deadline_type?: string;
          deadline_date?: string | null;
          goal_reason?: string | null;
          goal_reason_other?: string | null;
          sex?: "female" | "male";
          birth_date?: string | null;
          age_years?: number | null;
          height_cm?: number;
          weight_unknown?: boolean;
          activity_level?: string;
          ideal_frequency?: string;
          preferred_slots?: string[];
          sleep_hours?: string;
          challenges?: string[];
          meal_change?: string | null;
          pain_areas?: string[];
          training_styles?: string[];
          medical_restrictions?: string | null;
          free_comment?: string | null;
          goal_photo_paths?: string[];
          created_at?: string;
        };
        Relationships: [];
      };
      year_review_2027_invites: {
        Row: {
          id: string;
          member_id: string;
          store_id: string | null;
          expires_at: string;
          line_sent_at: string | null;
          responded_at: string | null;
          client_note_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          store_id?: string | null;
          expires_at: string;
          line_sent_at?: string | null;
          responded_at?: string | null;
          client_note_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          store_id?: string | null;
          expires_at?: string;
          line_sent_at?: string | null;
          responded_at?: string | null;
          client_note_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      year_review_2027_responses: {
        Row: {
          id: string;
          invite_id: string | null;
          member_id: string;
          store_id: string | null;
          client_note_id: string | null;
          q1_change: string;
          q2_changes: string[];
          q2_other: string | null;
          q3_goals: string[];
          q3_other: string | null;
          q4_detail: string | null;
          q5_support: string[];
          q5_other: string | null;
          q6_photo_path: string | null;
          q7_photo_note: string | null;
          q8_likes: string[];
          q8_other: string | null;
          q9_improvements: string[];
          q9_other: string | null;
          q10_slots: string[];
          q11_comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          invite_id?: string | null;
          member_id: string;
          store_id?: string | null;
          client_note_id?: string | null;
          q1_change: string;
          q2_changes?: string[];
          q2_other?: string | null;
          q3_goals?: string[];
          q3_other?: string | null;
          q4_detail?: string | null;
          q5_support?: string[];
          q5_other?: string | null;
          q6_photo_path?: string | null;
          q7_photo_note?: string | null;
          q8_likes?: string[];
          q8_other?: string | null;
          q9_improvements?: string[];
          q9_other?: string | null;
          q10_slots?: string[];
          q11_comment?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          invite_id?: string | null;
          member_id?: string;
          store_id?: string | null;
          client_note_id?: string | null;
          q1_change?: string;
          q2_changes?: string[];
          q2_other?: string | null;
          q3_goals?: string[];
          q3_other?: string | null;
          q4_detail?: string | null;
          q5_support?: string[];
          q5_other?: string | null;
          q6_photo_path?: string | null;
          q7_photo_note?: string | null;
          q8_likes?: string[];
          q8_other?: string | null;
          q9_improvements?: string[];
          q9_other?: string | null;
          q10_slots?: string[];
          q11_comment?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      member_weight_progress_ai_comments: {
        Row: {
          id: string;
          member_id: string;
          year_month: string;
          exercise: string;
          next_target: number;
          rule_reason: string | null;
          ai_rationale: string;
          trainer_tip: string;
          source_hash: string;
          model: string | null;
          generated_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          year_month: string;
          exercise: string;
          next_target: number;
          rule_reason?: string | null;
          ai_rationale?: string;
          trainer_tip?: string;
          source_hash: string;
          model?: string | null;
          generated_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          year_month?: string;
          exercise?: string;
          next_target?: number;
          rule_reason?: string | null;
          ai_rationale?: string;
          trainer_tip?: string;
          source_hash?: string;
          model?: string | null;
          generated_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      session_survey_invites: {
        Row: {
          id: string;
          member_id: string;
          trainer_id: string;
          store_id: string;
          session_date: string;
          client_note_id: string | null;
          line_sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          trainer_id: string;
          store_id: string;
          session_date: string;
          client_note_id?: string | null;
          line_sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          trainer_id?: string;
          store_id?: string;
          session_date?: string;
          client_note_id?: string | null;
          line_sent_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      session_survey_responses: {
        Row: {
          id: string;
          invite_id: string;
          member_id: string;
          trainer_id: string;
          store_id: string;
          session_date: string;
          rating: number;
          highlights: string[];
          intensity_feedback: string;
          comment_general: string | null;
          comment_improve: string | null;
          comment_questions: string | null;
          needs_followup: boolean;
          followup_status: "none" | "pending" | "done";
          followup_note: string | null;
          followup_handled_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          invite_id: string;
          member_id: string;
          trainer_id: string;
          store_id: string;
          session_date: string;
          rating: number;
          highlights?: string[];
          intensity_feedback: string;
          comment_general?: string | null;
          comment_improve?: string | null;
          comment_questions?: string | null;
          needs_followup?: boolean;
          followup_status?: "none" | "pending" | "done";
          followup_note?: string | null;
          followup_handled_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          invite_id?: string;
          member_id?: string;
          trainer_id?: string;
          store_id?: string;
          session_date?: string;
          rating?: number;
          highlights?: string[];
          intensity_feedback?: string;
          comment_general?: string | null;
          comment_improve?: string | null;
          comment_questions?: string | null;
          needs_followup?: boolean;
          followup_status?: "none" | "pending" | "done";
          followup_note?: string | null;
          followup_handled_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      pre_session_survey_responses: {
        Row: {
          id: string;
          reservation_id: string;
          member_id: string;
          trainer_id: string | null;
          store_id: string;
          session_start_at: string;
          condition_score: number;
          meal_status: "eaten" | "not_eaten" | "light_only";
          intensity_preference: "light" | "moderate" | "hard";
          session_format: "training" | "stretch" | "both" | null;
          request_focus: string | null;
          concern: string | null;
          free_comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reservation_id: string;
          member_id: string;
          trainer_id?: string | null;
          store_id: string;
          session_start_at: string;
          condition_score: number;
          meal_status: "eaten" | "not_eaten" | "light_only";
          intensity_preference: "light" | "moderate" | "hard";
          session_format?: "training" | "stretch" | "both" | null;
          request_focus?: string | null;
          concern?: string | null;
          free_comment?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          reservation_id?: string;
          member_id?: string;
          trainer_id?: string | null;
          store_id?: string;
          session_start_at?: string;
          condition_score?: number;
          meal_status?: "eaten" | "not_eaten" | "light_only";
          intensity_preference?: "light" | "moderate" | "hard";
          session_format?: "training" | "stretch" | "both" | null;
          request_focus?: string | null;
          concern?: string | null;
          free_comment?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      reservations: {
        Row: {
          id: string;
          store_id: string;
          member_id: string | null;
          trainer_id: string | null;
          start_at: string;
          end_at: string;
          session_type: string | null;
          reschedule_count?: number;
          last_rescheduled_at?: string | null;
          status: string;
          notes: string | null;
          guest_name?: string | null;
          blocks_capacity?: boolean;
          quota_consumed?: boolean;
          tickets_consumed?: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          member_id?: string | null;
          trainer_id?: string | null;
          start_at: string;
          end_at: string;
          session_type?: string | null;
          reschedule_count?: number;
          last_rescheduled_at?: string | null;
          status: string;
          notes?: string | null;
          guest_name?: string | null;
          blocks_capacity?: boolean;
          quota_consumed?: boolean;
          tickets_consumed?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          member_id?: string | null;
          trainer_id?: string | null;
          start_at?: string;
          end_at?: string;
          session_type?: string | null;
          reschedule_count?: number;
          last_rescheduled_at?: string | null;
          status?: string;
          notes?: string | null;
          guest_name?: string | null;
          blocks_capacity?: boolean;
          quota_consumed?: boolean;
          tickets_consumed?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      trainers: {
        Row: {
          id: string;
          user_id: string | null;
          store_id: string;
          display_name: string;
          email: string | null;
          hourly_rate_yen: number | null;
          hourly_rate: number;
          monthly_pass_cost: number;
          is_active: boolean;
          line_user_id?: string | null;
          line_channel_key?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          store_id: string;
          display_name: string;
          email?: string | null;
          hourly_rate_yen?: number | null;
          hourly_rate?: number;
          monthly_pass_cost?: number;
          is_active?: boolean;
          line_user_id?: string | null;
          line_channel_key?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          store_id?: string;
          display_name?: string;
          email?: string | null;
          hourly_rate_yen?: number | null;
          hourly_rate?: number;
          monthly_pass_cost?: number;
          is_active?: boolean;
          line_user_id?: string | null;
          line_channel_key?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      mid_month_low_booking_dispatches: {
        Row: {
          id: string;
          year_month: string;
          member_code: string;
          with_photo: boolean;
          sent_at: string;
        };
        Insert: {
          id?: string;
          year_month: string;
          member_code: string;
          with_photo?: boolean;
          sent_at?: string;
        };
        Update: {
          id?: string;
          year_month?: string;
          member_code?: string;
          with_photo?: boolean;
          sent_at?: string;
        };
        Relationships: [];
      };
      store_marketing_accounts: {
        Row: {
          store_id: string;
          instagram_username: string | null;
          instagram_user_id: string | null;
          meta_ad_account_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          store_id: string;
          instagram_username?: string | null;
          instagram_user_id?: string | null;
          meta_ad_account_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          store_id?: string;
          instagram_username?: string | null;
          instagram_user_id?: string | null;
          meta_ad_account_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      line_follow_events: {
        Row: {
          id: string;
          line_channel_key: string;
          store_id: string | null;
          line_user_id: string;
          event_type: "follow" | "unfollow";
          followed_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          line_channel_key: string;
          store_id?: string | null;
          line_user_id: string;
          event_type: "follow" | "unfollow";
          followed_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          line_channel_key?: string;
          store_id?: string | null;
          line_user_id?: string;
          event_type?: "follow" | "unfollow";
          followed_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      instagram_follower_snapshots: {
        Row: {
          id: string;
          store_id: string;
          snapshot_date: string;
          followers_count: number;
          source: "meta_api" | "manual";
          captured_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          snapshot_date: string;
          followers_count: number;
          source?: "meta_api" | "manual";
          captured_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          snapshot_date?: string;
          followers_count?: number;
          source?: "meta_api" | "manual";
          captured_at?: string;
        };
        Relationships: [];
      };
      line_follower_snapshots: {
        Row: {
          id: string;
          store_id: string;
          line_channel_key: string;
          snapshot_date: string;
          followers_count: number;
          blocks: number | null;
          source: string;
          captured_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          line_channel_key: string;
          snapshot_date: string;
          followers_count: number;
          blocks?: number | null;
          source?: string;
          captured_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          line_channel_key?: string;
          snapshot_date?: string;
          followers_count?: number;
          blocks?: number | null;
          source?: string;
          captured_at?: string;
        };
        Relationships: [];
      };
      meta_ads_daily_insights: {
        Row: {
          id: string;
          store_id: string;
          insight_date: string;
          spend: number;
          impressions: number | null;
          clicks: number | null;
          reach: number | null;
          source: "meta_api" | "manual";
          raw: Record<string, unknown> | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          insight_date: string;
          spend?: number;
          impressions?: number | null;
          clicks?: number | null;
          reach?: number | null;
          source?: "meta_api" | "manual";
          raw?: Record<string, unknown> | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          insight_date?: string;
          spend?: number;
          impressions?: number | null;
          clicks?: number | null;
          reach?: number | null;
          source?: "meta_api" | "manual";
          raw?: Record<string, unknown> | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      marketing_report_dispatches: {
        Row: {
          id: string;
          report_kind: "daily" | "weekly";
          period_key: string;
          sent_at: string;
        };
        Insert: {
          id?: string;
          report_kind: "daily" | "weekly";
          period_key: string;
          sent_at?: string;
        };
        Update: {
          id?: string;
          report_kind?: "daily" | "weekly";
          period_key?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      member_weight_logs: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          weight_kg: number;
          body_fat_pct: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          weight_kg: number;
          body_fat_pct?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          weight_kg?: number;
          body_fat_pct?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_meal_logs: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          meal_slot: string;
          photo_path: string | null;
          note: string | null;
          items: string[] | null;
          kcal: number;
          protein_g: number;
          fat_g: number;
          carb_g: number;
          alcohol_g: number | null;
          confidence: number | null;
          source: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          meal_slot: string;
          photo_path?: string | null;
          note?: string | null;
          items?: string[] | null;
          kcal: number;
          protein_g: number;
          fat_g: number;
          carb_g: number;
          alcohol_g?: number | null;
          confidence?: number | null;
          source?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          meal_slot?: string;
          photo_path?: string | null;
          note?: string | null;
          items?: string[] | null;
          kcal?: number;
          fat_g?: number;
          protein_g?: number;
          carb_g?: number;
          alcohol_g?: number | null;
          confidence?: number | null;
          source?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      meal_barcode_products: {
        Row: {
          barcode: string;
          name: string;
          kcal: number;
          protein_g: number;
          fat_g: number;
          carb_g: number;
          confirm_count: number;
          last_member_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          barcode: string;
          name: string;
          kcal: number;
          protein_g: number;
          fat_g: number;
          carb_g: number;
          confirm_count?: number;
          last_member_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          barcode?: string;
          name?: string;
          kcal?: number;
          protein_g?: number;
          fat_g?: number;
          carb_g?: number;
          confirm_count?: number;
          last_member_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_lifestyle_logs: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          water_ml: number | null;
          alcohol_drinks: number | null;
          bowel_count: number | null;
          bowel_quality: string | null;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          water_ml?: number | null;
          alcohol_drinks?: number | null;
          bowel_count?: number | null;
          bowel_quality?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          water_ml?: number | null;
          alcohol_drinks?: number | null;
          bowel_count?: number | null;
          bowel_quality?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_training_logs: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          kind: "gym" | "self" | "cardio" | "rest";
          parts: string[];
          duration_min: number | null;
          condition: "good" | "normal" | "hard" | null;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          kind: "gym" | "self" | "cardio" | "rest";
          parts?: string[];
          duration_min?: number | null;
          condition?: "good" | "normal" | "hard" | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          kind?: "gym" | "self" | "cardio" | "rest";
          parts?: string[];
          duration_min?: number | null;
          condition?: "good" | "normal" | "hard" | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_meal_reminder_settings: {
        Row: {
          member_id: string;
          breakfast_time: string;
          lunch_time: string;
          dinner_time: string;
          snack_time: string;
          line_delivery_trial_started_at?: string | null;
          line_delivery_trial_ends_at?: string | null;
          updated_at: string;
        };
        Insert: {
          member_id: string;
          breakfast_time?: string;
          lunch_time?: string;
          dinner_time?: string;
          snack_time?: string;
          line_delivery_trial_started_at?: string | null;
          line_delivery_trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          member_id?: string;
          breakfast_time?: string;
          lunch_time?: string;
          dinner_time?: string;
          snack_time?: string;
          line_delivery_trial_started_at?: string | null;
          line_delivery_trial_ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      meal_personal_reminder_dispatches: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          meal_slot: string;
          sent_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          meal_slot: string;
          sent_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          meal_slot?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      morning_weight_reminder_dispatches: {
        Row: {
          id: string;
          member_id: string;
          log_date: string;
          sent_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          log_date: string;
          sent_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          log_date?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      trainer_managed_stores: {
        Row: {
          trainer_id: string;
          store_id: string;
          created_at: string;
        };
        Insert: {
          trainer_id: string;
          store_id: string;
          created_at?: string;
        };
        Update: {
          trainer_id?: string;
          store_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      open_slot_task_reports: {
        Row: {
          id: string;
          store_id: string;
          slot_start_at: string;
          slot_end_at: string;
          task_key: string;
          task_label: string;
          detail: string | null;
          operator_trainer_id: string | null;
          operator_name: string | null;
          member_id: string | null;
          member_label: string | null;
          reservation_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          slot_start_at: string;
          slot_end_at: string;
          task_key: string;
          task_label: string;
          detail?: string | null;
          operator_trainer_id?: string | null;
          operator_name?: string | null;
          member_id?: string | null;
          member_label?: string | null;
          reservation_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          slot_start_at?: string;
          slot_end_at?: string;
          task_key?: string;
          task_label?: string;
          detail?: string | null;
          operator_trainer_id?: string | null;
          operator_name?: string | null;
          member_id?: string | null;
          member_label?: string | null;
          reservation_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      trainer_ops_messages: {
        Row: {
          id: string;
          trainer_id: string;
          store_id: string | null;
          kind: "order" | "report" | "feedback" | "other";
          body: string;
          status: "open" | "done";
          created_at: string;
          done_at: string | null;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          store_id?: string | null;
          kind: "order" | "report" | "feedback" | "other";
          body: string;
          status?: "open" | "done";
          created_at?: string;
          done_at?: string | null;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          store_id?: string | null;
          kind?: "order" | "report" | "feedback" | "other";
          body?: string;
          status?: "open" | "done";
          created_at?: string;
          done_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {};
    Functions: {};
    Enums: {};
    CompositeTypes: {};
  };
}

