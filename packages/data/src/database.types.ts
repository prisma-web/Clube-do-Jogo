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
      account_deletion_requests: {
        Row: {
          processed_at: string | null
          requested_at: string
          user_id: string
        }
        Insert: {
          processed_at?: string | null
          requested_at?: string
          user_id: string
        }
        Update: {
          processed_at?: string | null
          requested_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_preferences: {
        Row: {
          diary_visibility: string
          library_visibility: string
          profile_locked: boolean
          push_enabled: boolean
          rating_scale: number
          use_club_theme: boolean
          user_id: string
        }
        Insert: {
          diary_visibility?: string
          library_visibility?: string
          profile_locked?: boolean
          push_enabled?: boolean
          rating_scale?: number
          use_club_theme?: boolean
          user_id: string
        }
        Update: {
          diary_visibility?: string
          library_visibility?: string
          profile_locked?: boolean
          push_enabled?: boolean
          rating_scale?: number
          use_club_theme?: boolean
          user_id?: string
        }
        Relationships: []
      }
      anonymous_request_limits: {
        Row: {
          bucket: string
          client_key: string
          hits: number
          window_start: string
        }
        Insert: {
          bucket: string
          client_key: string
          hits: number
          window_start: string
        }
        Update: {
          bucket?: string
          client_key?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      backlogs: {
        Row: {
          created_at: string
          game_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "backlogs_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_manual_reviews: {
        Row: {
          created_at: string
          event_id: string
          order_id: string
          payload: Json
          reason: string
          resolved_at: string | null
          status: string
        }
        Insert: {
          created_at?: string
          event_id: string
          order_id: string
          payload: Json
          reason: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          order_id?: string
          payload?: Json
          reason?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_manual_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "checkout_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_webhook_events: {
        Row: {
          event_type: string
          id: string
          order_id: string | null
          received_at: string
        }
        Insert: {
          event_type: string
          id: string
          order_id?: string | null
          received_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          order_id?: string | null
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_webhook_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "checkout_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_game_links: {
        Row: {
          catalog_id: string
          game_id: string
          revision: number
        }
        Insert: {
          catalog_id: string
          game_id: string
          revision?: number
        }
        Update: {
          catalog_id?: string
          game_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "catalog_game_links_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: true
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      checkout_orders: {
        Row: {
          amount_cents: number
          buyer_id: string | null
          club_id: string
          created_at: string
          currency: string
          id: string
          months: number | null
          product: string
          provider_session: string | null
          status: string
          theme_id: string | null
        }
        Insert: {
          amount_cents: number
          buyer_id?: string | null
          club_id: string
          created_at?: string
          currency?: string
          id?: string
          months?: number | null
          product: string
          provider_session?: string | null
          status?: string
          theme_id?: string | null
        }
        Update: {
          amount_cents?: number
          buyer_id?: string | null
          club_id?: string
          created_at?: string
          currency?: string
          id?: string
          months?: number | null
          product?: string
          provider_session?: string | null
          status?: string
          theme_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkout_orders_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_orders_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "theme_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      club_audit_events: {
        Row: {
          action: string
          actor_id: string | null
          club_id: string
          created_at: string
          id: string
          payload: Json
        }
        Insert: {
          action: string
          actor_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          payload?: Json
        }
        Update: {
          action?: string
          actor_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "club_audit_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_boosts: {
        Row: {
          club_id: string
          ends_at: string
          id: string
          order_id: string | null
          purchaser_id: string | null
          revoked_at: string | null
          starts_at: string
        }
        Insert: {
          club_id: string
          ends_at: string
          id?: string
          order_id?: string | null
          purchaser_id?: string | null
          revoked_at?: string | null
          starts_at: string
        }
        Update: {
          club_id?: string
          ends_at?: string
          id?: string
          order_id?: string | null
          purchaser_id?: string | null
          revoked_at?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_boosts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_comments: {
        Row: {
          body: string
          club_id: string
          club_month: string
          created_at: string
          cycle_id: string | null
          game_id: string
          id: string
          mentioned_user_ids: string[]
          parent_id: string | null
          spoiler: boolean
          spoiler_hint: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          club_id: string
          club_month: string
          created_at?: string
          cycle_id?: string | null
          game_id: string
          id?: string
          mentioned_user_ids?: string[]
          parent_id?: string | null
          spoiler?: boolean
          spoiler_hint?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          club_id?: string
          club_month?: string
          created_at?: string
          cycle_id?: string | null
          game_id?: string
          id?: string
          mentioned_user_ids?: string[]
          parent_id?: string | null
          spoiler?: boolean
          spoiler_hint?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_comments_club_id_cycle_id_fkey"
            columns: ["club_id", "cycle_id"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "id"]
          },
          {
            foreignKeyName: "club_comments_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_comments_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "club_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      club_cycle_changes: {
        Row: {
          after_cycle: Json
          before_cycle: Json | null
          club_id: string
          created_at: string
          id: string
          reverted_at: string | null
        }
        Insert: {
          after_cycle: Json
          before_cycle?: Json | null
          club_id: string
          created_at?: string
          id?: string
          reverted_at?: string | null
        }
        Update: {
          after_cycle?: Json
          before_cycle?: Json | null
          club_id?: string
          created_at?: string
          id?: string
          reverted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_cycle_changes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_cycle_events: {
        Row: {
          action: string
          club_id: string
          created_at: string
          cycle_month: string
          game_id: string
          id: string
          performed_by: string
          previous_game_id: string | null
          redo_invalidated_at: string | null
          reverted_at: string | null
          reverted_by: string | null
        }
        Insert: {
          action: string
          club_id: string
          created_at?: string
          cycle_month: string
          game_id: string
          id?: string
          performed_by: string
          previous_game_id?: string | null
          redo_invalidated_at?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
        }
        Update: {
          action?: string
          club_id?: string
          created_at?: string
          cycle_month?: string
          game_id?: string
          id?: string
          performed_by?: string
          previous_game_id?: string | null
          redo_invalidated_at?: string | null
          reverted_at?: string | null
          reverted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_cycle_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_cycle_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_cycle_events_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_cycle_events_previous_game_id_fkey"
            columns: ["previous_game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_cycle_events_reverted_by_fkey"
            columns: ["reverted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_cycles: {
        Row: {
          closed_at: string | null
          club_id: string
          ends_at: string | null
          game_id: string | null
          id: string
          month: string
          selected_by: string | null
          started_at: string
          status: string
        }
        Insert: {
          closed_at?: string | null
          club_id: string
          ends_at?: string | null
          game_id?: string | null
          id?: string
          month: string
          selected_by?: string | null
          started_at?: string
          status: string
        }
        Update: {
          closed_at?: string | null
          club_id?: string
          ends_at?: string | null
          game_id?: string | null
          id?: string
          month?: string
          selected_by?: string | null
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_cycles_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_cycles_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      club_invites: {
        Row: {
          club_id: string
          code_hash: string | null
          created_at: string
          email: string | null
          expires_at: string | null
          id: string
          invited_by: string
          max_uses: number | null
          revoked_at: string | null
          token_hash: string
          uses: number
        }
        Insert: {
          club_id: string
          code_hash?: string | null
          created_at?: string
          email?: string | null
          expires_at?: string | null
          id?: string
          invited_by: string
          max_uses?: number | null
          revoked_at?: string | null
          token_hash: string
          uses?: number
        }
        Update: {
          club_id?: string
          code_hash?: string | null
          created_at?: string
          email?: string | null
          expires_at?: string | null
          id?: string
          invited_by?: string
          max_uses?: number | null
          revoked_at?: string | null
          token_hash?: string
          uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_invites_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meeting_option_votes: {
        Row: {
          club_id: string
          created_at: string
          id: string
          meeting_id: string
          option_id: string
          user_id: string
        }
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          meeting_id: string
          option_id: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          meeting_id?: string
          option_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_meeting_option_votes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_option_votes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "club_meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_option_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "club_meeting_options"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meeting_options: {
        Row: {
          club_id: string
          created_at: string
          id: string
          kind: string
          location_name: string | null
          location_url: string | null
          meeting_id: string
          proposed_by: string | null
          starts_at: string | null
        }
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          kind: string
          location_name?: string | null
          location_url?: string | null
          meeting_id: string
          proposed_by?: string | null
          starts_at?: string | null
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          kind?: string
          location_name?: string | null
          location_url?: string | null
          meeting_id?: string
          proposed_by?: string | null
          starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_meeting_options_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_options_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "club_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meeting_rsvps: {
        Row: {
          club_id: string
          created_at: string
          id: string
          meeting_id: string
          reason: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          meeting_id: string
          reason?: string | null
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          meeting_id?: string
          reason?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_meeting_rsvps_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meeting_rsvps_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "club_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      club_meetings: {
        Row: {
          awaiting_next_cycle: boolean
          cancel_reason: string | null
          cancelled_at: string | null
          changed_at: string | null
          club_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          cycle_id: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          location_name: string | null
          location_url: string | null
          mode: string
          notes: string | null
          starts_at: string | null
          status: string
          title: string | null
          updated_at: string
        }
        Insert: {
          awaiting_next_cycle?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          changed_at?: string | null
          club_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          location_name?: string | null
          location_url?: string | null
          mode?: string
          notes?: string | null
          starts_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          awaiting_next_cycle?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          changed_at?: string | null
          club_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          location_name?: string | null
          location_url?: string | null
          mode?: string
          notes?: string | null
          starts_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_meetings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_meetings_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_memberships: {
        Row: {
          club_id: string
          joined_at: string
          role: string
          status: string
          user_id: string
        }
        Insert: {
          club_id: string
          joined_at?: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          club_id?: string
          joined_at?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_memberships_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_message_reactions: {
        Row: {
          club_id: string
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          club_id: string
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_message_reactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "club_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      club_messages: {
        Row: {
          body: string
          club_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          mentioned_user_ids: string[]
          parent_id: string | null
          spoiler: boolean
          spoiler_hint: string | null
          thread_id: string
          thread_kind: string
          user_id: string
        }
        Insert: {
          body: string
          club_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentioned_user_ids?: string[]
          parent_id?: string | null
          spoiler?: boolean
          spoiler_hint?: string | null
          thread_id: string
          thread_kind: string
          user_id: string
        }
        Update: {
          body?: string
          club_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentioned_user_ids?: string[]
          parent_id?: string | null
          spoiler?: boolean
          spoiler_hint?: string | null
          thread_id?: string
          thread_kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_messages_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_messages_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "club_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      club_months: {
        Row: {
          closed_at: string | null
          created_at: string
          finalized_at: string
          game_id: string
          month: string
          selected_by: string | null
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          closed_at?: string | null
          created_at?: string
          finalized_at?: string
          game_id: string
          month: string
          selected_by?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          finalized_at?: string
          game_id?: string
          month?: string
          selected_by?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_months_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_months_selected_by_fkey"
            columns: ["selected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_months_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_pictures: {
        Row: {
          club_id: string
          crop: Json | null
          image_data_url: string | null
          image_url: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          club_id: string
          crop?: Json | null
          image_data_url?: string | null
          image_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          club_id?: string
          crop?: Json | null
          image_data_url?: string | null
          image_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_pictures_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_reports: {
        Row: {
          club_id: string
          created_at: string
          id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          target_user_id: string | null
        }
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          target_user_id?: string | null
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_reports_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_rewards: {
        Row: {
          club_id: string
          club_month: string
          code: string
          created_at: string
          cycle_id: string | null
          description: string | null
          eligibility: string
          id: string
          image_url: string | null
          kind: string
          name: string
          theme_id: string | null
        }
        Insert: {
          club_id: string
          club_month: string
          code: string
          created_at?: string
          cycle_id?: string | null
          description?: string | null
          eligibility?: string
          id?: string
          image_url?: string | null
          kind: string
          name: string
          theme_id?: string | null
        }
        Update: {
          club_id?: string
          club_month?: string
          code?: string
          created_at?: string
          cycle_id?: string | null
          description?: string | null
          eligibility?: string
          id?: string
          image_url?: string | null
          kind?: string
          name?: string
          theme_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_rewards_club_id_cycle_id_fkey"
            columns: ["club_id", "cycle_id"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "id"]
          },
          {
            foreignKeyName: "club_rewards_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_settings: {
        Row: {
          active_theme: string
          art: number | null
          club_id: string
          cycle_days: number
          default_thread_level: string
          member_invites: boolean
          picture_updated_at: string | null
          secret_voting: boolean
          timezone: string
          vote_limit: number
          vote_limit_custom: boolean
          votes_revealed_cycle: string | null
        }
        Insert: {
          active_theme?: string
          art?: number | null
          club_id: string
          cycle_days?: number
          default_thread_level?: string
          member_invites?: boolean
          picture_updated_at?: string | null
          secret_voting?: boolean
          timezone?: string
          vote_limit?: number
          vote_limit_custom?: boolean
          votes_revealed_cycle?: string | null
        }
        Update: {
          active_theme?: string
          art?: number | null
          club_id?: string
          cycle_days?: number
          default_thread_level?: string
          member_invites?: boolean
          picture_updated_at?: string | null
          secret_voting?: boolean
          timezone?: string
          vote_limit?: number
          vote_limit_custom?: boolean
          votes_revealed_cycle?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_settings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: true
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_settings_votes_revealed_cycle_fkey"
            columns: ["votes_revealed_cycle"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_theme_licenses: {
        Row: {
          club_id: string
          order_id: string
          revoked_at: string | null
          theme_id: string
        }
        Insert: {
          club_id: string
          order_id: string
          revoked_at?: string | null
          theme_id: string
        }
        Update: {
          club_id?: string
          order_id?: string
          revoked_at?: string | null
          theme_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_theme_licenses_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_theme_licenses_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "checkout_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_theme_licenses_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "theme_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          slug: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          slug: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      comment_reactions: {
        Row: {
          club_id: string
          club_month: string
          comment_id: string
          created_at: string
          cycle_id: string | null
          emoji: string
          game_id: string
          id: string
          user_id: string
        }
        Insert: {
          club_id: string
          club_month: string
          comment_id: string
          created_at?: string
          cycle_id?: string | null
          emoji: string
          game_id: string
          id?: string
          user_id: string
        }
        Update: {
          club_id?: string
          club_month?: string
          comment_id?: string
          created_at?: string
          cycle_id?: string | null
          emoji?: string
          game_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_reactions_club_id_cycle_id_fkey"
            columns: ["club_id", "cycle_id"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "id"]
          },
          {
            foreignKeyName: "comment_reactions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "club_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_reactions_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      completed_games: {
        Row: {
          created_at: string
          game_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "completed_games_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_note_snapshots: {
        Row: {
          body: string
          captured_at: string
          club_id: string
          created_at: string
          cycle_month: string
          game_id: string
          image_data_url: string | null
          image_key: string | null
          note_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          captured_at?: string
          club_id: string
          created_at: string
          cycle_month: string
          game_id: string
          image_data_url?: string | null
          image_key?: string | null
          note_id: string
          updated_at: string
          user_id: string
        }
        Update: {
          body?: string
          captured_at?: string
          club_id?: string
          created_at?: string
          cycle_month?: string
          game_id?: string
          image_data_url?: string | null
          image_key?: string | null
          note_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cycle_note_snapshots_club_id_cycle_month_fkey"
            columns: ["club_id", "cycle_month"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "month"]
          },
          {
            foreignKeyName: "cycle_note_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_note_snapshots_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_progress_snapshots: {
        Row: {
          captured_at: string
          club_id: string
          cycle_month: string
          finished_at: string | null
          game_id: string
          id: string
          rating: number | null
          rating_details: Json | null
          rating_mode: string
          started_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          captured_at?: string
          club_id: string
          cycle_month: string
          finished_at?: string | null
          game_id: string
          id?: string
          rating?: number | null
          rating_details?: Json | null
          rating_mode?: string
          started_at?: string | null
          status: string
          user_id: string
        }
        Update: {
          captured_at?: string
          club_id?: string
          cycle_month?: string
          finished_at?: string | null
          game_id?: string
          id?: string
          rating?: number | null
          rating_details?: Json | null
          rating_mode?: string
          started_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cycle_progress_snapshots_club_id_cycle_month_fkey"
            columns: ["club_id", "cycle_month"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "month"]
          },
          {
            foreignKeyName: "cycle_progress_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_progress_snapshots_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_progress_snapshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      favorite_games: {
        Row: {
          created_at: string
          game_id: string
          hidden: boolean
          id: string
          position: number | null
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          hidden?: boolean
          id?: string
          position?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          hidden?: boolean
          id?: string
          position?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorite_games_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_requests: {
        Row: {
          created_at: string
          requester_id: string
          target_id: string
        }
        Insert: {
          created_at?: string
          requester_id: string
          target_id: string
        }
        Update: {
          created_at?: string
          requester_id?: string
          target_id?: string
        }
        Relationships: []
      }
      game_list_items: {
        Row: {
          added_at: string
          game_id: string
          list_id: string
          note: string | null
          position: number
        }
        Insert: {
          added_at?: string
          game_id: string
          list_id: string
          note?: string | null
          position: number
        }
        Update: {
          added_at?: string
          game_id?: string
          list_id?: string
          note?: string | null
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_list_items_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_list_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "game_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      game_lists: {
        Row: {
          created_at: string
          description: string | null
          id: string
          owner_id: string
          ranked: boolean
          slug: string | null
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          owner_id?: string
          ranked?: boolean
          slug?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          owner_id?: string
          ranked?: boolean
          slug?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: []
      }
      game_logs: {
        Row: {
          created_at: string
          ended_precision: string | null
          feed_at: string | null
          game_id: string
          id: string
          implied: boolean
          liked: boolean
          platform: string | null
          played_on: string
          rating: number | null
          rating_details: Json | null
          replay: boolean
          review: string | null
          spoiler: boolean
          started_on: string | null
          started_precision: string | null
          status_after: string | null
          updated_at: string
          user_id: string
          visibility: string
        }
        Insert: {
          created_at?: string
          ended_precision?: string | null
          feed_at?: string | null
          game_id: string
          id?: string
          implied?: boolean
          liked?: boolean
          platform?: string | null
          played_on?: string
          rating?: number | null
          rating_details?: Json | null
          replay?: boolean
          review?: string | null
          spoiler?: boolean
          started_on?: string | null
          started_precision?: string | null
          status_after?: string | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          ended_precision?: string | null
          feed_at?: string | null
          game_id?: string
          id?: string
          implied?: boolean
          liked?: boolean
          platform?: string | null
          played_on?: string
          rating?: number | null
          rating_details?: Json | null
          replay?: boolean
          review?: string | null
          spoiler?: boolean
          started_on?: string | null
          started_precision?: string | null
          status_after?: string | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_logs_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_notes: {
        Row: {
          body: string
          created_at: string
          game_id: string
          id: string
          image_data_url: string | null
          image_key: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          game_id: string
          id?: string
          image_data_url?: string | null
          image_key?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          game_id?: string
          id?: string
          image_data_url?: string | null
          image_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_notes_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_progress: {
        Row: {
          finished_at: string | null
          game_id: string
          id: string
          rating: number | null
          rating_details: Json | null
          rating_mode: string
          started_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          finished_at?: string | null
          game_id: string
          id?: string
          rating?: number | null
          rating_details?: Json | null
          rating_mode?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          finished_at?: string | null
          game_id?: string
          id?: string
          rating?: number | null
          rating_details?: Json | null
          rating_mode?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_progress_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_statuses: {
        Row: {
          created_at: string
          game_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          game_id: string
          status: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          game_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_statuses_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          average_rating: number | null
          created_at: string
          created_by: string | null
          custom_club_id: string | null
          description: string | null
          duration_hours: number | null
          genres: string[] | null
          id: string
          igdb_id: number | null
          image_url: string | null
          merged_at: string | null
          merged_into: string | null
          platform_ids: number[]
          platforms: string[] | null
          release_date: string | null
          release_year: number | null
          screenshot_urls: string[] | null
          slug: string | null
          title: string
          trailer_url: string | null
          winner_month: string | null
        }
        Insert: {
          average_rating?: number | null
          created_at?: string
          created_by?: string | null
          custom_club_id?: string | null
          description?: string | null
          duration_hours?: number | null
          genres?: string[] | null
          id?: string
          igdb_id?: number | null
          image_url?: string | null
          merged_at?: string | null
          merged_into?: string | null
          platform_ids?: number[]
          platforms?: string[] | null
          release_date?: string | null
          release_year?: number | null
          screenshot_urls?: string[] | null
          slug?: string | null
          title: string
          trailer_url?: string | null
          winner_month?: string | null
        }
        Update: {
          average_rating?: number | null
          created_at?: string
          created_by?: string | null
          custom_club_id?: string | null
          description?: string | null
          duration_hours?: number | null
          genres?: string[] | null
          id?: string
          igdb_id?: number | null
          image_url?: string | null
          merged_at?: string | null
          merged_into?: string | null
          platform_ids?: number[]
          platforms?: string[] | null
          release_date?: string | null
          release_year?: number | null
          screenshot_urls?: string[] | null
          slug?: string | null
          title?: string
          trailer_url?: string | null
          winner_month?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "games_custom_club_id_fkey"
            columns: ["custom_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_bolao_submissions: {
        Row: {
          confirmed_at: string | null
          created_at: string
          edition_year: number
          updated_at: string
          user_id: string
        }
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          edition_year: number
          updated_at?: string
          user_id: string
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          edition_year?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goty_bolao_submissions_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
          {
            foreignKeyName: "goty_bolao_submissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_bolao_votes: {
        Row: {
          category_id: string
          created_at: string
          edition_year: number
          id: string
          nominee_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          edition_year: number
          id?: string
          nominee_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          edition_year?: number
          id?: string
          nominee_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goty_bolao_votes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "goty_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_bolao_votes_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
          {
            foreignKeyName: "goty_bolao_votes_nominee_id_fkey"
            columns: ["nominee_id"]
            isOneToOne: false
            referencedRelation: "goty_nominees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_bolao_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_categories: {
        Row: {
          created_at: string
          description: string
          display_order: number
          edition_year: number
          id: string
          name: string
          name_pt: string
          section: string
          slug: string
          winner_nominee_id: string | null
          winner_set_at: string | null
          winner_set_by: string | null
        }
        Insert: {
          created_at?: string
          description?: string
          display_order: number
          edition_year: number
          id: string
          name: string
          name_pt: string
          section?: string
          slug: string
          winner_nominee_id?: string | null
          winner_set_at?: string | null
          winner_set_by?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          display_order?: number
          edition_year?: number
          id?: string
          name?: string
          name_pt?: string
          section?: string
          slug?: string
          winner_nominee_id?: string | null
          winner_set_at?: string | null
          winner_set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goty_categories_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
          {
            foreignKeyName: "goty_categories_winner_nominee_fk"
            columns: ["winner_nominee_id"]
            isOneToOne: false
            referencedRelation: "goty_nominees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_categories_winner_set_by_fkey"
            columns: ["winner_set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_events: {
        Row: {
          ceremony_at: string | null
          club_id: string | null
          created_at: string
          edition_year: number
          personal_voting_open: boolean
          source_name: string
          source_url: string
          source_verified_at: string | null
          status: string
          subtitle: string
          title: string
          updated_at: string
          voting_closes_at: string | null
          voting_opens_at: string | null
        }
        Insert: {
          ceremony_at?: string | null
          club_id?: string | null
          created_at?: string
          edition_year: number
          personal_voting_open?: boolean
          source_name: string
          source_url: string
          source_verified_at?: string | null
          status?: string
          subtitle: string
          title: string
          updated_at?: string
          voting_closes_at?: string | null
          voting_opens_at?: string | null
        }
        Update: {
          ceremony_at?: string | null
          club_id?: string | null
          created_at?: string
          edition_year?: number
          personal_voting_open?: boolean
          source_name?: string
          source_url?: string
          source_verified_at?: string | null
          status?: string
          subtitle?: string
          title?: string
          updated_at?: string
          voting_closes_at?: string | null
          voting_opens_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goty_events_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_nominees: {
        Row: {
          category_id: string
          created_at: string
          display_order: number
          edition_year: number
          game_id: string | null
          game_query: string | null
          id: string
          igdb_id: number | null
          image_url: string | null
          nominee_kind: string
          slug: string
          subtitle: string | null
          title: string
        }
        Insert: {
          category_id: string
          created_at?: string
          display_order: number
          edition_year: number
          game_id?: string | null
          game_query?: string | null
          id: string
          igdb_id?: number | null
          image_url?: string | null
          nominee_kind?: string
          slug: string
          subtitle?: string | null
          title: string
        }
        Update: {
          category_id?: string
          created_at?: string
          display_order?: number
          edition_year?: number
          game_id?: string | null
          game_query?: string | null
          id?: string
          igdb_id?: number | null
          image_url?: string | null
          nominee_kind?: string
          slug?: string
          subtitle?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "goty_nominees_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "goty_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_nominees_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
          {
            foreignKeyName: "goty_nominees_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      goty_personal_categories: {
        Row: {
          created_at: string
          description: string
          display_order: number
          edition_year: number
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          description?: string
          display_order: number
          edition_year: number
          id: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          description?: string
          display_order?: number
          edition_year?: number
          id?: string
          name?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "goty_personal_categories_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
        ]
      }
      goty_personal_picks: {
        Row: {
          category_id: string
          created_at: string
          edition_year: number
          game_genres: string[]
          game_id: string | null
          game_image_url: string | null
          game_platforms: string[]
          game_release_year: number | null
          game_title: string
          id: string
          igdb_id: number | null
          release_eligibility: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          edition_year: number
          game_genres?: string[]
          game_id?: string | null
          game_image_url?: string | null
          game_platforms?: string[]
          game_release_year?: number | null
          game_title: string
          id?: string
          igdb_id?: number | null
          release_eligibility?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          edition_year?: number
          game_genres?: string[]
          game_id?: string | null
          game_image_url?: string | null
          game_platforms?: string[]
          game_release_year?: number | null
          game_title?: string
          id?: string
          igdb_id?: number | null
          release_eligibility?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goty_personal_picks_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "goty_personal_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_personal_picks_edition_year_fkey"
            columns: ["edition_year"]
            isOneToOne: false
            referencedRelation: "goty_events"
            referencedColumns: ["edition_year"]
          },
          {
            foreignKeyName: "goty_personal_picks_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goty_personal_picks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      link_slug_history: {
        Row: {
          kind: string
          retired_at: string
          slug: string
          target_id: string
        }
        Insert: {
          kind: string
          retired_at?: string
          slug: string
          target_id: string
        }
        Update: {
          kind?: string
          retired_at?: string
          slug?: string
          target_id?: string
        }
        Relationships: []
      }
      list_sorts: {
        Row: {
          list_id: string
          sort: string
          updated_at: string
          user_id: string
        }
        Insert: {
          list_id: string
          sort: string
          updated_at?: string
          user_id: string
        }
        Update: {
          list_id?: string
          sort?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "list_sorts_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "game_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_sorts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_reminders: {
        Row: {
          claimed_at: string | null
          created_at: string
          due_at: string
          id: string
          kind: string
          meeting_id: string
          user_id: string
        }
        Insert: {
          claimed_at?: string | null
          created_at?: string
          due_at: string
          id?: string
          kind: string
          meeting_id: string
          user_id: string
        }
        Update: {
          claimed_at?: string | null
          created_at?: string
          due_at?: string
          id?: string
          kind?: string
          meeting_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_reminders_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "club_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      native_push_attempts: {
        Row: {
          attempt_number: number
          delivery_id: string
          error_code: string | null
          error_message: string | null
          expo_push_token: string
          finished_at: string | null
          id: string
          raw_receipt: Json | null
          raw_ticket: Json | null
          receipt_outcome: string | null
          send_outcome: string
          started_at: string
          ticket_id: string | null
          uncertain: boolean
          worker_id: string
        }
        Insert: {
          attempt_number: number
          delivery_id: string
          error_code?: string | null
          error_message?: string | null
          expo_push_token: string
          finished_at?: string | null
          id?: string
          raw_receipt?: Json | null
          raw_ticket?: Json | null
          receipt_outcome?: string | null
          send_outcome?: string
          started_at?: string
          ticket_id?: string | null
          uncertain?: boolean
          worker_id: string
        }
        Update: {
          attempt_number?: number
          delivery_id?: string
          error_code?: string | null
          error_message?: string | null
          expo_push_token?: string
          finished_at?: string | null
          id?: string
          raw_receipt?: Json | null
          raw_ticket?: Json | null
          receipt_outcome?: string | null
          send_outcome?: string
          started_at?: string
          ticket_id?: string | null
          uncertain?: boolean
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "native_push_attempts_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "native_push_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      native_push_deliveries: {
        Row: {
          attempt_count: number
          channel: string
          created_at: string
          delivered_at: string | null
          event_key: string
          id: string
          installation_id: string
          last_error_code: string | null
          last_error_message: string | null
          lease_expires_at: string | null
          lease_id: string | null
          message: Json
          next_attempt_at: string
          project_id: string
          receipt_attempt_count: number
          recipient_user_id: string
          status: string
          ticket_attempt_id: string | null
          ticket_id: string | null
          updated_at: string
        }
        Insert: {
          attempt_count?: number
          channel?: string
          created_at?: string
          delivered_at?: string | null
          event_key: string
          id?: string
          installation_id: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_id?: string | null
          message: Json
          next_attempt_at?: string
          project_id: string
          receipt_attempt_count?: number
          recipient_user_id: string
          status?: string
          ticket_attempt_id?: string | null
          ticket_id?: string | null
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          channel?: string
          created_at?: string
          delivered_at?: string | null
          event_key?: string
          id?: string
          installation_id?: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_id?: string | null
          message?: Json
          next_attempt_at?: string
          project_id?: string
          receipt_attempt_count?: number
          recipient_user_id?: string
          status?: string
          ticket_attempt_id?: string | null
          ticket_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "native_push_deliveries_installation_id_fkey"
            columns: ["installation_id"]
            isOneToOne: false
            referencedRelation: "native_push_installations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "native_push_deliveries_ticket_attempt_fk"
            columns: ["ticket_attempt_id"]
            isOneToOne: false
            referencedRelation: "native_push_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      native_push_installations: {
        Row: {
          active: boolean
          created_at: string
          expo_push_token: string
          id: string
          installation_id: string
          linked_at: string
          platform: string
          project_id: string
          unlinked_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          expo_push_token: string
          id?: string
          installation_id: string
          linked_at?: string
          platform: string
          project_id: string
          unlinked_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          expo_push_token?: string
          id?: string
          installation_id?: string
          linked_at?: string
          platform?: string
          project_id?: string
          unlinked_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          event_id: string
          state: string
          subscription_id: string
          updated_at: string
        }
        Insert: {
          event_id: string
          state: string
          subscription_id: string
          updated_at?: string
        }
        Update: {
          event_id?: string
          state?: string
          subscription_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "notification_outbox"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          available_at: string
          club_id: string
          created_at: string
          event_key: string
          id: string
          last_error: string | null
          lease_until: string | null
          notification_id: string | null
          payload: Json
          recipient_user_id: string | null
          state: string
        }
        Insert: {
          attempts?: number
          available_at?: string
          club_id: string
          created_at?: string
          event_key: string
          id?: string
          last_error?: string | null
          lease_until?: string | null
          notification_id?: string | null
          payload: Json
          recipient_user_id?: string | null
          state?: string
        }
        Update: {
          attempts?: number
          available_at?: string
          club_id?: string
          created_at?: string
          event_key?: string
          id?: string
          last_error?: string | null
          lease_until?: string | null
          notification_id?: string | null
          payload?: Json
          recipient_user_id?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "user_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          free_members: number
          premium_grace_days: number
          profile_themes: boolean
          singleton: boolean
        }
        Insert: {
          free_members?: number
          premium_grace_days?: number
          profile_themes?: boolean
          singleton?: boolean
        }
        Update: {
          free_members?: number
          premium_grace_days?: number
          profile_themes?: boolean
          singleton?: boolean
        }
        Relationships: []
      }
      product_daily_metric_shards: {
        Row: {
          count: number
          day: string
          event: string
          shard: number
        }
        Insert: {
          count?: number
          day: string
          event: string
          shard: number
        }
        Update: {
          count?: number
          day?: string
          event?: string
          shard?: number
        }
        Relationships: []
      }
      product_daily_metrics: {
        Row: {
          count: number
          day: string
          event: string
        }
        Insert: {
          count?: number
          day: string
          event: string
        }
        Update: {
          count?: number
          day?: string
          event?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_crop: Json | null
          avatar_url: string | null
          backdrop_cuts: number[] | null
          backdrop_framing: Json | null
          backdrop_game_ids: string[] | null
          backdrop_intensity: number | null
          backdrop_tone: string | null
          bio: string | null
          created_at: string | null
          email: string | null
          favorite_genres: string[] | null
          id: string
          name: string | null
          profile_theme: string | null
          slug: string | null
          updated_at: string
        }
        Insert: {
          avatar_crop?: Json | null
          avatar_url?: string | null
          backdrop_cuts?: number[] | null
          backdrop_framing?: Json | null
          backdrop_game_ids?: string[] | null
          backdrop_intensity?: number | null
          backdrop_tone?: string | null
          bio?: string | null
          created_at?: string | null
          email?: string | null
          favorite_genres?: string[] | null
          id: string
          name?: string | null
          profile_theme?: string | null
          slug?: string | null
          updated_at?: string
        }
        Update: {
          avatar_crop?: Json | null
          avatar_url?: string | null
          backdrop_cuts?: number[] | null
          backdrop_framing?: Json | null
          backdrop_game_ids?: string[] | null
          backdrop_intensity?: number | null
          backdrop_tone?: string | null
          bio?: string | null
          created_at?: string | null
          email?: string | null
          favorite_genres?: string[] | null
          id?: string
          name?: string | null
          profile_theme?: string | null
          slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_notification_deliveries: {
        Row: {
          created_at: string
          event_key: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_key: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_key?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      push_notification_states: {
        Row: {
          state_key: string
          updated_at: string
          value_uuid: string | null
        }
        Insert: {
          state_key: string
          updated_at?: string
          value_uuid?: string | null
        }
        Update: {
          state_key?: string
          updated_at?: string
          value_uuid?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ranking_snapshots: {
        Row: {
          club_id: string
          completed_count: number
          completed_user_ids: string[]
          finalized_at: string
          game_id: string
          legacy_total_points: number | null
          neutral_count: number
          neutral_user_ids: string[]
          playtime_points: number
          position: number
          rating_multiplier: number
          target_month: string
          total_points: number
          unavailable_count: number
          unavailable_user_ids: string[]
          vote_count: number
          voter_ids: string[]
          voting_month: string
          would_not_play_count: number
          would_not_play_user_ids: string[]
          would_play_count: number
          would_play_user_ids: string[]
        }
        Insert: {
          club_id: string
          completed_count?: number
          completed_user_ids?: string[]
          finalized_at?: string
          game_id: string
          legacy_total_points?: number | null
          neutral_count?: number
          neutral_user_ids?: string[]
          playtime_points: number
          position: number
          rating_multiplier: number
          target_month: string
          total_points: number
          unavailable_count?: number
          unavailable_user_ids?: string[]
          vote_count?: number
          voter_ids?: string[]
          voting_month: string
          would_not_play_count?: number
          would_not_play_user_ids?: string[]
          would_play_count?: number
          would_play_user_ids?: string[]
        }
        Update: {
          club_id?: string
          completed_count?: number
          completed_user_ids?: string[]
          finalized_at?: string
          game_id?: string
          legacy_total_points?: number | null
          neutral_count?: number
          neutral_user_ids?: string[]
          playtime_points?: number
          position?: number
          rating_multiplier?: number
          target_month?: string
          total_points?: number
          unavailable_count?: number
          unavailable_user_ids?: string[]
          vote_count?: number
          voter_ids?: string[]
          voting_month?: string
          would_not_play_count?: number
          would_not_play_user_ids?: string[]
          would_play_count?: number
          would_play_user_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "ranking_snapshots_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ranking_snapshots_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      request_limits: {
        Row: {
          actor: string
          bucket: string
          hits: number
          window_start: string
        }
        Insert: {
          actor: string
          bucket: string
          hits: number
          window_start: string
        }
        Update: {
          actor?: string
          bucket?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      role_events: {
        Row: {
          changed_by: string
          created_at: string
          id: string
          new_role: string
          previous_role: string
          target_user_id: string
        }
        Insert: {
          changed_by: string
          created_at?: string
          id?: string
          new_role: string
          previous_role: string
          target_user_id: string
        }
        Update: {
          changed_by?: string
          created_at?: string
          id?: string
          new_role?: string
          previous_role?: string
          target_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_events_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shelf_positions: {
        Row: {
          game_id: string
          placed_at: string
          position: number
          shelf: string
          user_id: string
        }
        Insert: {
          game_id: string
          placed_at?: string
          position: number
          shelf: string
          user_id: string
        }
        Update: {
          game_id?: string
          placed_at?: string
          position?: number
          shelf?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_positions_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shelf_positions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shelf_sorts: {
        Row: {
          shelf: string
          sort: string
          updated_at: string
          user_id: string
        }
        Insert: {
          shelf: string
          sort: string
          updated_at?: string
          user_id: string
        }
        Update: {
          shelf?: string
          sort?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_sorts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_posts: {
        Row: {
          body: string
          cover_url: string | null
          id: string
          link: string | null
          published_at: string | null
          summary: string | null
          title: string
        }
        Insert: {
          body?: string
          cover_url?: string | null
          id?: string
          link?: string | null
          published_at?: string | null
          summary?: string | null
          title: string
        }
        Update: {
          body?: string
          cover_url?: string | null
          id?: string
          link?: string | null
          published_at?: string | null
          summary?: string | null
          title?: string
        }
        Relationships: []
      }
      theme_catalog: {
        Row: {
          active: boolean
          id: string
          name: string
          price_cents: number
        }
        Insert: {
          active?: boolean
          id: string
          name: string
          price_cents?: number
        }
        Update: {
          active?: boolean
          id?: string
          name?: string
          price_cents?: number
        }
        Relationships: []
      }
      thread_notification_prefs: {
        Row: {
          club_id: string
          level: string
          thread_id: string
          thread_kind: string
          updated_at: string
          user_id: string
        }
        Insert: {
          club_id: string
          level?: string
          thread_id: string
          thread_kind: string
          updated_at?: string
          user_id: string
        }
        Update: {
          club_id?: string
          level?: string
          thread_id?: string
          thread_kind?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "thread_notification_prefs_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_user_id: string
          user_id: string
        }
        Insert: {
          blocked_user_id: string
          user_id: string
        }
        Update: {
          blocked_user_id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_follows: {
        Row: {
          created_at: string
          followee_id: string
          follower_id: string
        }
        Insert: {
          created_at?: string
          followee_id: string
          follower_id: string
        }
        Update: {
          created_at?: string
          followee_id?: string
          follower_id?: string
        }
        Relationships: []
      }
      user_notifications: {
        Row: {
          actor_id: string | null
          club_id: string | null
          created_at: string
          dedupe_key: string | null
          href: string
          id: string
          kind: string
          payload: Json
          read_at: string | null
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          club_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          href: string
          id?: string
          kind: string
          payload?: Json
          read_at?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          club_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          href?: string
          id?: string
          kind?: string
          payload?: Json
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_notifications_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_platforms: {
        Row: {
          abbreviation: string | null
          created_at: string
          id: string
          igdb_platform_id: number
          logo_url: string | null
          name: string
          position: number | null
          user_id: string
        }
        Insert: {
          abbreviation?: string | null
          created_at?: string
          id?: string
          igdb_platform_id: number
          logo_url?: string | null
          name: string
          position?: number | null
          user_id: string
        }
        Update: {
          abbreviation?: string | null
          created_at?: string
          id?: string
          igdb_platform_id?: number
          logo_url?: string | null
          name?: string
          position?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_reward_grants: {
        Row: {
          granted_at: string
          id: string
          reward_id: string
          seen_at: string | null
          user_id: string
        }
        Insert: {
          granted_at?: string
          id?: string
          reward_id: string
          seen_at?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          id?: string
          reward_id?: string
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_reward_grants_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "club_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_reward_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          role: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          role?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          role?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vote_threshold_notification_states: {
        Row: {
          club_id: string
          notification_open: boolean
          notification_sequence: number
          notified_at: string | null
          opened_at: string | null
          updated_at: string
          user_id: string
          vote_month: string
        }
        Insert: {
          club_id: string
          notification_open?: boolean
          notification_sequence?: number
          notified_at?: string | null
          opened_at?: string | null
          updated_at?: string
          user_id: string
          vote_month: string
        }
        Update: {
          club_id?: string
          notification_open?: boolean
          notification_sequence?: number
          notified_at?: string | null
          opened_at?: string | null
          updated_at?: string
          user_id?: string
          vote_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "vote_threshold_notification_states_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      votes: {
        Row: {
          choice: string
          club_id: string
          created_at: string
          cycle_id: string | null
          game_id: string
          id: string
          reason: string | null
          reason_text: string | null
          user_id: string
          vote_month: string
        }
        Insert: {
          choice?: string
          club_id: string
          created_at?: string
          cycle_id?: string | null
          game_id: string
          id?: string
          reason?: string | null
          reason_text?: string | null
          user_id: string
          vote_month: string
        }
        Update: {
          choice?: string
          club_id?: string
          created_at?: string
          cycle_id?: string | null
          game_id?: string
          id?: string
          reason?: string | null
          reason_text?: string | null
          user_id?: string
          vote_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "votes_club_id_cycle_id_fkey"
            columns: ["club_id", "cycle_id"]
            isOneToOne: false
            referencedRelation: "club_cycles"
            referencedColumns: ["club_id", "id"]
          },
          {
            foreignKeyName: "votes_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "votes_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_club_invite: { Args: { invite_hash: string }; Returns: string }
      accept_club_invite_outcome: {
        Args: { invite_hash: string }
        Returns: Json
      }
      acknowledge_reward_grant: {
        Args: { target_grant_id: string }
        Returns: undefined
      }
      add_meeting_option: {
        Args: {
          option_kind: string
          option_starts_at?: string
          place_name?: string
          place_url?: string
          target_meeting: string
        }
        Returns: Json
      }
      answer_follow_request: {
        Args: { accept: boolean; requester: string }
        Returns: boolean
      }
      api_gate: { Args: { bucket_name?: string }; Returns: string }
      approve_club_meeting: { Args: { target_meeting: string }; Returns: Json }
      archive_club: { Args: { target_club: string }; Returns: undefined }
      arrange_favorite_games: {
        Args: { hidden_ids?: string[]; shown_ids: string[] }
        Returns: undefined
      }
      assert_invite_usable: {
        Args: {
          invitation: Database["public"]["Tables"]["club_invites"]["Row"]
        }
        Returns: undefined
      }
      audience_sees_diary: {
        Args: { as_follower: boolean; visibility: string }
        Returns: boolean
      }
      can_read_library: { Args: { target_user: string }; Returns: boolean }
      can_view_profile: { Args: { target_user: string }; Returns: boolean }
      cancel_club_meeting: {
        Args: { reason?: string; target_meeting: string }
        Returns: Json
      }
      cast_vote: {
        Args: {
          target_choice?: string
          target_club: string
          target_game: string
          target_reason?: string
          target_reason_text?: string
          target_vote_month: string
        }
        Returns: Json
      }
      claim_due_meeting_reminders: {
        Args: { as_of?: string; target_limit?: number }
        Returns: number
      }
      claim_native_push_deliveries: {
        Args: { target_limit: number; target_worker_id: string }
        Returns: {
          attempt_id: string
          attempt_number: number
          delivery_id: string
          expo_push_token: string
          installation_id: string
          message: Json
          project_id: string
        }[]
      }
      claim_native_push_receipts: {
        Args: { target_limit: number; target_worker_id: string }
        Returns: {
          attempt_id: string
          delivery_id: string
          expo_push_token: string
          installation_id: string
          receipt_attempt_number: number
          ticket_id: string
        }[]
      }
      claim_ranking_leader_notification: {
        Args: {
          expected_previous_leader_id: string
          new_leader_id: string
          target_club_id: string
          target_vote_month: string
        }
        Returns: boolean
      }
      claim_user_push_jobs: {
        Args: { target_limit?: number }
        Returns: {
          attempt: number
          club_id: string
          event_key: string
          job_id: string
          message: Json
          recipient_user_id: string
        }[]
      }
      claim_vote_threshold_notifications: {
        Args: {
          source_user_id: string
          target_club_id: string
          target_vote_month: string
        }
        Returns: {
          notification_sequence: number
          recipient_user_id: string
        }[]
      }
      club_badge_input: { Args: { target_club: string }; Returns: Json }
      club_capabilities: { Args: { target_club: string }; Returns: Json }
      club_meeting_detail: { Args: { target_meeting: string }; Returns: Json }
      club_meetings_overview: {
        Args: { include_history?: boolean; target_club: string }
        Returns: Json
      }
      club_member_ids: {
        Args: { roles?: string[]; target_club: string }
        Returns: string[]
      }
      club_member_list: {
        Args: { include_banned?: boolean; target_club: string }
        Returns: {
          avatar_crop: Json
          avatar_url: string
          name: string
          role: string
          status: string
          user_id: string
        }[]
      }
      club_ranking: {
        Args: { target_club: string; vote_month: string }
        Returns: Json
      }
      club_ranking_compact: {
        Args: { target_club: string; vote_month: string }
        Returns: Json
      }
      club_role: { Args: { target_club: string }; Returns: string }
      club_vote_participation: { Args: { target_club: string }; Returns: Json }
      club_vote_privacy: { Args: { target_club: string }; Returns: Json }
      complete_club_meeting: { Args: { target_meeting: string }; Returns: Json }
      complete_user_push_job: {
        Args: { delivered: boolean; error_code?: string; target_job: string }
        Returns: string
      }
      complete_vote_threshold_notification: {
        Args: { target_club_id: string; target_vote_month: string }
        Returns: boolean
      }
      consume_anonymous_request_limit: {
        Args: { bucket_name?: string; client_key: string }
        Returns: boolean
      }
      consume_request_limit: { Args: { bucket_name: string }; Returns: boolean }
      create_club: {
        Args: { club_name: string; club_slug: string }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          slug: string
        }
        SetofOptions: {
          from: "*"
          to: "clubs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_club_invite: {
        Args: {
          expires_in?: number
          max_uses?: number
          target_club: string
          with_code?: boolean
        }
        Returns: Json
      }
      create_club_meeting: {
        Args: {
          meeting_game?: string
          meeting_mode?: string
          meeting_notes?: string
          meeting_starts_at?: string
          meeting_title?: string
          place_name?: string
          place_url?: string
          target_club: string
          target_cycle?: string
        }
        Returns: Json
      }
      create_custom_game: {
        Args: {
          cover?: string
          game_description?: string
          game_platform?: string
          game_title: string
          game_year?: number
          target_club: string
        }
        Returns: {
          average_rating: number | null
          created_at: string
          created_by: string | null
          custom_club_id: string | null
          description: string | null
          duration_hours: number | null
          genres: string[] | null
          id: string
          igdb_id: number | null
          image_url: string | null
          merged_at: string | null
          merged_into: string | null
          platform_ids: number[]
          platforms: string[] | null
          release_date: string | null
          release_year: number | null
          screenshot_urls: string[] | null
          title: string
          trailer_url: string | null
          winner_month: string | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      custom_game_suggestions: {
        Args: never
        Returns: {
          clubs: number
          custom_game_ids: string[]
          cycles: number
          demand: number
          description: string
          first_requested_at: string
          last_requested_at: string
          people: number
          platforms: string[]
          release_year: number
          title: string
          title_key: string
          votes: number
        }[]
      }
      custom_game_title_key: { Args: { value: string }; Returns: string }
      decide_club_meeting: {
        Args: {
          meeting_starts_at?: string
          place_name?: string
          place_option?: string
          place_url?: string
          target_meeting: string
          time_option?: string
        }
        Returns: Json
      }
      delete_custom_game: { Args: { target_game: string }; Returns: undefined }
      delete_registro: {
        Args: { target_game: string; target_registro: string }
        Returns: Json
      }
      delete_thread_message: {
        Args: { message_id: string; thread_kind: string }
        Returns: undefined
      }
      edit_thread_message: {
        Args: {
          mentions?: string[]
          message_body: string
          message_id: string
          message_spoiler?: boolean
          message_spoiler_hint?: string
          thread_kind: string
        }
        Returns: Json
      }
      enqueue_native_push_deliveries: {
        Args: {
          excluded_user_id?: string
          target_event_key: string
          target_message: Json
          target_project_id: string
          target_user_ids?: string[]
        }
        Returns: number
      }
      explore_friends: { Args: never; Returns: Json }
      explore_home: { Args: never; Returns: Json }
      finalize_closed_club_months: { Args: never; Returns: undefined }
      follow_counts: { Args: { target_user: string }; Returns: Json }
      follow_suggestions: { Args: { max_results?: number }; Returns: Json }
      follow_user: { Args: { target_user: string }; Returns: boolean }
      freeze_cycle_game_state: {
        Args: { snapshot_cycle: string; snapshot_game_id: string }
        Returns: undefined
      }
      freeze_cycle_ranking: {
        Args: { target_cycle: string; voting_cycle: string }
        Returns: undefined
      }
      freeze_scoped_cycle: {
        Args: { cycle_key: string; next_key: string; target_club: string }
        Returns: undefined
      }
      freeze_scoped_cycle_base: {
        Args: { cycle_key: string; next_key: string; target_club: string }
        Returns: undefined
      }
      friend_activity: {
        Args: { before?: string; page_size?: number }
        Returns: Json
      }
      fulfill_order: {
        Args: {
          event_id: string
          event_type: string
          paid_amount: number
          target_order: string
        }
        Returns: undefined
      }
      game_club_relations: { Args: { target_game: string }; Returns: Json }
      get_club_game_undo_preview: {
        Args: { change_event_id: string }
        Returns: Json
      }
      goty_can_manage: { Args: { target_edition: number }; Returns: boolean }
      goty_edition_role: { Args: { target_edition: number }; Returns: string }
      internal_club_plan: { Args: { target_club: string }; Returns: Json }
      is_admin: { Args: { check_user_id?: string }; Returns: boolean }
      is_catalog_game: { Args: { target_game: string }; Returns: boolean }
      is_goty_bolao_open: {
        Args: { check_edition_year: number }
        Returns: boolean
      }
      is_goty_personal_open: {
        Args: { check_edition_year: number }
        Returns: boolean
      }
      link_custom_game_cover: {
        Args: { cover_url: string; inline_md5: string; target_game: string }
        Returns: boolean
      }
      link_slugify: { Args: { source: string }; Returns: string }
      list_club_invites: {
        Args: { include_inactive?: boolean; target_club: string }
        Returns: Json
      }
      list_own_sessions: { Args: never; Returns: Json }
      list_summaries: {
        Args: { as_follower?: boolean; target_owner: string }
        Returns: Json
      }
      manage_club_member: {
        Args: { action: string; target_club: string; target_user: string }
        Returns: undefined
      }
      mark_notifications_read: { Args: { ids?: string[] }; Returns: number }
      meeting_for_update: {
        Args: { target_meeting: string }
        Returns: {
          awaiting_next_cycle: boolean
          cancel_reason: string | null
          cancelled_at: string | null
          changed_at: string | null
          club_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          cycle_id: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          location_name: string | null
          location_url: string | null
          mode: string
          notes: string | null
          starts_at: string | null
          status: string
          title: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "club_meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      meeting_label: {
        Args: { target: Database["public"]["Tables"]["club_meetings"]["Row"] }
        Returns: string
      }
      merge_custom_game: {
        Args: { custom_game: string; official_game: string }
        Returns: Json
      }
      my_club_cards: { Args: never; Returns: Json }
      my_club_ids: { Args: { roles?: string[] }; Returns: string[] }
      my_follow_requests: { Args: never; Returns: Json }
      my_followee_ids: { Args: never; Returns: string[] }
      my_pending_votes: { Args: never; Returns: Json }
      normalize_invite_code: { Args: { raw: string }; Returns: string }
      normalized_spoiler_hint: {
        Args: { hint: string; is_spoiler: boolean }
        Returns: string
      }
      notify_meeting: {
        Args: {
          extra?: Json
          m: Database["public"]["Tables"]["club_meetings"]["Row"]
          push_recipients?: string[]
          recipients: string[]
          target_dedupe?: string
          target_kind: string
        }
        Returns: number
      }
      notify_users: {
        Args: {
          push_body?: string
          push_recipients?: string[]
          push_title?: string
          recipients: string[]
          target_actor: string
          target_club: string
          target_dedupe?: string
          target_href: string
          target_kind: string
          target_payload: Json
        }
        Returns: number
      }
      open_vote_threshold_notification: {
        Args: { target_club_id: string; target_vote_month: string }
        Returns: boolean
      }
      pending_vote_reminders: { Args: { target_users: string[] }; Returns: Json }
      place_shelf_games: {
        Args: { game_ids: string[]; positions: number[]; target_shelf: string }
        Returns: Json
      }
      plain_message_text: { Args: { body: string }; Returns: string }
      post_thread_message: {
        Args: {
          mentions?: string[]
          message_body: string
          message_spoiler?: boolean
          message_spoiler_hint?: string
          reply_to?: string
          thread_id: string
          thread_kind: string
        }
        Returns: Json
      }
      preview_club_invite: { Args: { token_or_code: string }; Returns: Json }
      profile_backdrop_game_ids: {
        Args: { owner_id: string }
        Returns: string[]
      }
      profile_follows: {
        Args: { direction?: string; max_results?: number; target_user: string }
        Returns: Json
      }
      profile_goty: {
        Args: { target_edition: number; target_user: string }
        Returns: Json
      }
      profile_preview_access: { Args: { as_follower?: boolean }; Returns: Json }
      profile_preview_favorites: {
        Args: { as_follower?: boolean }
        Returns: {
          created_at: string
          game_id: string
          hidden: boolean
          id: string
          position: number | null
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "favorite_games"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      profile_preview_lists: {
        Args: { as_follower?: boolean }
        Returns: {
          created_at: string
          description: string | null
          id: string
          owner_id: string
          ranked: boolean
          title: string
          updated_at: string
          visibility: string
        }[]
        SetofOptions: {
          from: "*"
          to: "game_lists"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      profile_preview_logs: {
        Args: { as_follower?: boolean }
        Returns: {
          created_at: string
          ended_precision: string | null
          feed_at: string | null
          game_id: string
          id: string
          implied: boolean
          liked: boolean
          platform: string | null
          played_on: string
          rating: number | null
          rating_details: Json | null
          replay: boolean
          review: string | null
          spoiler: boolean
          started_on: string | null
          started_precision: string | null
          status_after: string | null
          updated_at: string
          user_id: string
          visibility: string
        }[]
        SetofOptions: {
          from: "*"
          to: "game_logs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      profile_preview_stats: { Args: { as_follower?: boolean }; Returns: Json }
      profile_stats: { Args: { target_user: string }; Returns: Json }
      project_catalog_game: {
        Args: { payload: Json }
        Returns: {
          average_rating: number | null
          created_at: string
          created_by: string | null
          custom_club_id: string | null
          description: string | null
          duration_hours: number | null
          genres: string[] | null
          id: string
          igdb_id: number | null
          image_url: string | null
          merged_at: string | null
          merged_into: string | null
          platform_ids: number[]
          platforms: string[] | null
          release_date: string | null
          release_year: number | null
          screenshot_urls: string[] | null
          title: string
          trailer_url: string | null
          winner_month: string | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      project_catalog_games: {
        Args: { payloads: Json }
        Returns: {
          catalog_id: string
          game: Json
        }[]
      }
      project_diary_progress: {
        Args: {
          next_details: Json
          next_rating: number
          next_status: string
          set_rating: boolean
          target_game: string
          target_user: string
        }
        Returns: undefined
      }
      public_club_card: {
        Args: { club_slug: string; with_picture?: boolean }
        Returns: Json
      }
      public_game_lists: {
        Args: { page_offset?: number; page_size?: number; target_game: string }
        Returns: Json
      }
      public_game_reviews: {
        Args: { page_offset?: number; page_size?: number; target_game: string }
        Returns: Json
      }
      public_profile: { Args: { target_user: string }; Returns: Json }
      readable_library_user_ids: { Args: never; Returns: string[] }
      record_native_push_receipt: {
        Args: {
          target_attempt_id: string
          target_delivery_id: string
          target_error_code: string
          target_error_message: string
          target_expo_push_token: string
          target_raw: Json
          target_retry_at: string
          target_status: string
          target_worker_id: string
        }
        Returns: boolean
      }
      record_native_push_ticket: {
        Args: {
          target_attempt_id: string
          target_delivery_id: string
          target_error_code: string
          target_error_message: string
          target_expo_push_token: string
          target_raw: Json
          target_retry_at: string
          target_status: string
          target_ticket_id: string
          target_uncertain: boolean
          target_worker_id: string
        }
        Returns: boolean
      }
      redeem_club_invite: { Args: { token_or_code: string }; Returns: Json }
      redo_club_game_change: {
        Args: { change_event_id: string }
        Returns: Json
      }
      refresh_meeting_reminders: {
        Args: { target_meeting: string; target_user?: string }
        Returns: undefined
      }
      register_native_push_installation: {
        Args: {
          target_expo_push_token: string
          target_installation_id: string
          target_platform: string
          target_project_id: string
        }
        Returns: Json
      }
      remove_follower: { Args: { target_user: string }; Returns: boolean }
      remove_meeting_option: {
        Args: { target_option: string }
        Returns: undefined
      }
      reorder_game_list: {
        Args: { game_ids: string[]; target_list: string }
        Returns: undefined
      }
      reorder_my_platforms: {
        Args: { platform_ids: number[] }
        Returns: undefined
      }
      resolve_club_invite: { Args: { token_or_code: string }; Returns: string }
      resolve_link: { Args: { link_kind: string; segment: string }; Returns: Json }
      revoke_club_invite: {
        Args: { target_invite: string }
        Returns: undefined
      }
      save_registro: {
        Args: { expected_status?: string; registro: Json; target_game: string }
        Returns: Json
      }
      save_trending_games: { Args: { entries: Json }; Returns: number }
      scoped_cycle_redo: { Args: { change_event_id: string }; Returns: Json }
      scoped_cycle_undo: {
        Args: { change_event_id: string; force_delete?: boolean }
        Returns: Json
      }
      scoped_cycle_undo_preview: {
        Args: { change_event_id: string }
        Returns: Json
      }
      search_lists: {
        Args: {
          genre_patterns?: string[]
          page_offset?: number
          page_size?: number
          platform_patterns?: string[]
          search?: string
          sort?: string
          year_from?: number
          year_to?: number
        }
        Returns: Json
      }
      search_people: {
        Args: {
          page_offset?: number
          page_size?: number
          search?: string
          sort?: string
        }
        Returns: Json
      }
      server_secret: { Args: { secret_name: string }; Returns: string }
      session_assured: { Args: never; Returns: boolean }
      set_club_game: {
        Args: { mode: string; selected_game_id: string }
        Returns: Json
      }
      set_club_picture: {
        Args: { picture: string; target_club: string }
        Returns: string
      }
      set_club_picture_crop: {
        Args: { picture_crop: Json; target_club: string }
        Returns: string
      }
      set_club_picture_url: {
        Args: { picture_url: string; target_club: string }
        Returns: string
      }
      set_club_votes_revealed: {
        Args: { revealed: boolean; target_club: string }
        Returns: Json
      }
      set_favorite_games: { Args: { game_ids: string[] }; Returns: Json }
      set_goty_category_winner: {
        Args: { target_category_id: string; target_winner_nominee_id?: string }
        Returns: undefined
      }
      set_goty_event_settings: {
        Args: {
          clear_voting_closes_at?: boolean
          next_personal_voting_open?: boolean
          next_status?: string
          next_voting_closes_at?: string
          target_edition_year: number
        }
        Returns: {
          ceremony_at: string | null
          club_id: string | null
          created_at: string
          edition_year: number
          personal_voting_open: boolean
          source_name: string
          source_url: string
          source_verified_at: string | null
          status: string
          subtitle: string
          title: string
          updated_at: string
          voting_closes_at: string | null
          voting_opens_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "goty_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_list_sort: {
        Args: { chosen: string; target_list: string }
        Returns: undefined
      }
      set_meeting_option_vote: {
        Args: { available?: boolean; target_option: string }
        Returns: boolean
      }
      set_meeting_rsvp: {
        Args: {
          rsvp_reason?: string
          rsvp_status: string
          target_meeting: string
        }
        Returns: Json
      }
      set_profile_theme: { Args: { new_theme: string }; Returns: undefined }
      set_shelf_sort: {
        Args: { chosen: string; target_shelf: string }
        Returns: undefined
      }
      set_scoped_club_game: {
        Args: { mode: string; selected_game_id: string; target_club: string }
        Returns: Json
      }
      set_thread_notification_level: {
        Args: { level: string; thread_id: string; thread_kind: string }
        Returns: string
      }
      set_thread_reaction: {
        Args: {
          enabled?: boolean
          message_id: string
          reaction: string
          thread_kind: string
        }
        Returns: boolean
      }
      set_thread_reaction_outcome: {
        Args: {
          enabled?: boolean
          message_id: string
          reaction: string
          thread_kind: string
        }
        Returns: Json
      }
      set_user_role: {
        Args: { new_role: string; target_user_id: string }
        Returns: undefined
      }
      social_profile_ids: { Args: never; Returns: string[] }
      spoiler_preview: {
        Args: { body: string; hint: string; is_spoiler: boolean }
        Returns: string
      }
      thread_club_id: {
        Args: { target_kind: string; target_thread: string }
        Returns: string
      }
      thread_message_items: {
        Args: {
          before?: string
          page_size?: number
          target_ids?: string[]
          target_kind: string
          target_thread: string
        }
        Returns: Json
      }
      thread_messages: {
        Args: {
          before?: string
          page_size?: number
          thread_id: string
          thread_kind: string
        }
        Returns: Json
      }
      trending_games: { Args: { page_size?: number }; Returns: Json }
      trending_signals: {
        Args: {
          at_most?: number
          half_life_days: number
          min_account_days: number
          min_people: number
          window_days: number
        }
        Returns: Json
      }
      undo_club_game_change: {
        Args: { change_event_id: string; force_delete?: boolean }
        Returns: Json
      }
      undo_registro: { Args: { undo: Json }; Returns: Json }
      unfollow_user: { Args: { target_user: string }; Returns: boolean }
      unlink_native_push_installation: {
        Args: {
          expected_expo_push_token: string
          target_installation_id: string
        }
        Returns: boolean
      }
      unread_notification_count: { Args: never; Returns: number }
      unread_notification_summary: { Args: never; Returns: Json }
      update_club_meeting: {
        Args: { changes: Json; target_meeting: string }
        Returns: Json
      }
      update_custom_game: {
        Args: {
          cover?: string
          game_description?: string
          game_platform?: string
          game_title: string
          game_year?: number
          target_game: string
        }
        Returns: {
          average_rating: number | null
          created_at: string
          created_by: string | null
          custom_club_id: string | null
          description: string | null
          duration_hours: number | null
          genres: string[] | null
          id: string
          igdb_id: number | null
          image_url: string | null
          merged_at: string | null
          merged_into: string | null
          platform_ids: number[]
          platforms: string[] | null
          release_date: string | null
          release_year: number | null
          screenshot_urls: string[] | null
          title: string
          trailer_url: string | null
          winner_month: string | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_goty_nominee_cover: {
        Args: {
          next_game_id?: string
          next_igdb_id?: number
          next_image_url: string
          target_nominee_id: string
        }
        Returns: undefined
      }
      visible_profile_ids: { Args: never; Returns: string[] }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

