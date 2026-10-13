/**
 * Database types.
 *
 * Kept in the repository so `npm run typecheck` works without a database.
 * Regenerate after any migration with:
 *
 *     npm run db:start && npm run db:types
 *
 * (that runs `supabase gen types typescript --local`, which overwrites this
 * file). The hand-written version below mirrors supabase/migrations/*.sql.
 *
 * Money columns are `app.money_amount`, a bigint bounded to +/-1e15 -- inside
 * JavaScript's safe-integer range, so PostgREST's JSON number is exact. RPC
 * aggregates return `text` instead, because an unbounded SUM would not be.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type MemberRole = 'owner' | 'editor' | 'viewer'
export type WorkspaceKind = 'personal' | 'shared'
export type AccountType = 'cash' | 'bank' | 'ewallet'
export type CategoryKind = 'income' | 'expense'
export type TransactionType = 'income' | 'expense' | 'transfer'
export type AuditAction = 'insert' | 'update' | 'delete'

type Timestamps = { created_at: string; updated_at: string }

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          display_name: string | null
          avatar_url: string | null
          theme: 'light' | 'dark' | 'system'
        } & Timestamps
        Insert: never
        // Only display_name, avatar_url and theme are granted at the column level.
        Update: {
          display_name?: string | null
          avatar_url?: string | null
          theme?: 'light' | 'dark' | 'system'
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          id: string
          name: string
          kind: WorkspaceKind
          created_by: string
        } & Timestamps
        // No INSERT policy: use create_shared_workspace().
        Insert: never
        Update: { name?: string }
        Relationships: []
      }
      workspace_members: {
        Row: {
          workspace_id: string
          user_id: string
          role: MemberRole
        } & Timestamps
        // No INSERT policy: membership comes from accept_invitation().
        Insert: never
        Update: { role?: MemberRole }
        Relationships: []
      }
      invitations: {
        // token_hash is withheld by a column-level grant and is not selectable.
        Row: {
          id: string
          workspace_id: string
          email: string
          role: MemberRole
          expires_at: string
          accepted_at: string | null
          accepted_by: string | null
          revoked_at: string | null
          created_by: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      accounts: {
        Row: {
          id: string
          workspace_id: string
          name: string
          type: AccountType
          icon: string
          color: string | null
          opening_balance: number
          opening_date: string
          archived_at: string | null
          created_by: string
        } & Timestamps
        Insert: {
          workspace_id: string
          name: string
          type: AccountType
          icon?: string
          color?: string | null
          opening_balance?: number
          opening_date: string
          created_by: string
        }
        Update: {
          name?: string
          type?: AccountType
          icon?: string
          color?: string | null
          opening_balance?: number
          opening_date?: string
          archived_at?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          id: string
          workspace_id: string
          name: string
          kind: CategoryKind
          icon: string
          color: string | null
          archived_at: string | null
          created_by: string
        } & Timestamps
        Insert: {
          workspace_id: string
          name: string
          kind: CategoryKind
          icon?: string
          color?: string | null
          created_by: string
        }
        Update: {
          name?: string
          icon?: string
          color?: string | null
          archived_at?: string | null
        }
        Relationships: []
      }
      transactions: {
        Row: {
          id: string
          workspace_id: string
          type: TransactionType
          amount: number
          occurred_on: string
          account_id: string
          transfer_account_id: string | null
          category_id: string | null
          payee: string | null
          note: string | null
          client_request_id: string
          category_kind: CategoryKind | null
          created_by: string
        } & Timestamps
        Insert: {
          workspace_id: string
          type: TransactionType
          amount: number
          occurred_on: string
          account_id: string
          transfer_account_id?: string | null
          category_id?: string | null
          payee?: string | null
          note?: string | null
          client_request_id: string
          created_by: string
        }
        Update: {
          type?: TransactionType
          amount?: number
          occurred_on?: string
          account_id?: string
          transfer_account_id?: string | null
          category_id?: string | null
          payee?: string | null
          note?: string | null
        }
        Relationships: []
      }
      budgets: {
        Row: {
          id: string
          workspace_id: string
          category_id: string
          month: string
          category_kind_locked: CategoryKind
          amount: number
          created_by: string
        } & Timestamps
        Insert: {
          workspace_id: string
          category_id: string
          month: string
          amount: number
          created_by: string
        }
        Update: { amount?: number }
        Relationships: []
      }
      audit_events: {
        // Append-only, written by a trigger. No client INSERT/UPDATE/DELETE.
        Row: {
          id: number
          workspace_id: string
          actor_id: string | null
          entity_type: string
          entity_id: string
          action: AuditAction
          before: Json | null
          after: Json | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      quick_add_tokens: {
        // token_hash is withheld by a column-level grant. Created via RPC only.
        Row: {
          id: string
          workspace_id: string
          /** Null for an any-account token, which learns the account per receipt layout. */
          account_id: string | null
          created_at: string
          last_used_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      quick_add_layouts: {
        // Receipt layouts an any-account token has learned. Written by quick_add
        // only; people can read and delete their own. The fingerprint is withheld.
        Row: {
          id: string
          workspace_id: string
          account_id: string
          created_at: string
          last_used_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      approved_emails: {
        // RLS on, zero policies: unreachable from the browser by design.
        Row: { email: string; note: string | null; created_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: {
      account_balances: {
        Row: { account_id: string; workspace_id: string; balance: string }
        Relationships: []
      }
    }
    Functions: {
      bootstrap_me: {
        Args: Record<string, never>
        Returns: Json
      }
      create_shared_workspace: {
        Args: { p_name: string }
        Returns: string
      }
      create_invitation: {
        Args: { p_workspace: string; p_email: string; p_role: MemberRole; p_ttl_hours?: number }
        Returns: Json
      }
      accept_invitation: {
        Args: { p_token: string }
        Returns: Json
      }
      revoke_invitation: {
        Args: { p_invitation: string }
        Returns: undefined
      }
      report_totals: {
        Args: {
          p_workspace: string
          p_from: string
          p_to: string
          p_type?: TransactionType | null
          p_account?: string | null
          p_category?: string | null
          p_search?: string | null
        }
        Returns: { income: string; expense: string; net: string; txn_count: number }[]
      }
      spending_by_category: {
        Args: { p_workspace: string; p_from: string; p_to: string }
        Returns: { category_id: string; category_name: string; color: string | null; total: string }[]
      }
      monthly_series: {
        Args: { p_workspace: string; p_months?: number; p_anchor?: string }
        Returns: { month: string; income: string; expense: string }[]
      }
      budget_progress: {
        Args: { p_workspace: string; p_month: string }
        Returns: {
          budget_id: string
          category_id: string
          category_name: string
          color: string | null
          amount: string
          spent: string
          updated_at: string
        }[]
      }
      create_quick_add_token: {
        /** p_account for a single-account token, p_workspace for an any-account one. */
        Args: { p_account?: string; p_workspace?: string }
        Returns: string
      }
      copy_budgets: {
        Args: { p_workspace: string; p_from: string; p_to: string }
        Returns: number
      }
    }
    Enums: {
      member_role: MemberRole
      workspace_kind: WorkspaceKind
      account_type: AccountType
      category_kind: CategoryKind
      transaction_type: TransactionType
      audit_action: AuditAction
    }
    CompositeTypes: Record<string, never>
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type Account = Tables<'accounts'>
export type Category = Tables<'categories'>
export type Transaction = Tables<'transactions'>
export type Budget = Tables<'budgets'>
export type Workspace = Tables<'workspaces'>
export type Profile = Tables<'profiles'>
export type Invitation = Tables<'invitations'>
export type AuditEvent = Tables<'audit_events'>
export type QuickAddToken = Tables<'quick_add_tokens'>
