// Database types generated from Supabase schema for Gelato Manager V2

export type UnitType = 'kg' | 'g' | 'L' | 'ml' | 'un';
export type OrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Delivered' | 'Cancelled';
export type EmployeeStatus = 'Active' | 'Inactive';
export type MovementType = 'IN' | 'OUT' | 'ADJUSTMENT';
export type SaleType = 'WEIGHT' | 'SCOOP' | 'UNIT' | 'COMBO' | 'ADDON';
export type TubStatus = 'PREPARING' | 'AVAILABLE' | 'IN_USE' | 'LOW' | 'EMPTY' | 'CLEANING' | 'INACTIVE';
export type PaymentMethod = 'DINHEIRO' | 'PIX' | 'CARTAO_DEBITO' | 'CARTAO_CREDITO' | 'VALE_REFEICAO' | 'OUTRO';
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      atividade_heartbeat: {
        Row: {
          data_hora: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          data_hora?: string | null
          id?: number
        }
        Update: {
          data_hora?: string | null
          id?: number
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string | null
          details: Json | null
          employee_id: string | null
          entity: string
          entity_id: string | null
          id: string
          terminal_code: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          details?: Json | null
          employee_id?: string | null
          entity: string
          entity_id?: string | null
          id?: string
          terminal_code?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          details?: Json | null
          employee_id?: string | null
          entity?: string
          entity_id?: string | null
          id?: string
          terminal_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          created_at: string | null
          employee_id: string | null
          id: string
          is_opening_float: boolean
          movement_type: string
          reason: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          employee_id?: string | null
          id?: string
          is_opening_float?: boolean
          movement_type: string
          reason: string
          session_id: string
        }
        Update: {
          amount?: number
          created_at?: string | null
          employee_id?: string | null
          id?: string
          is_opening_float?: boolean
          movement_type?: string
          reason?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_register_sessions: {
        Row: {
          closed_at: string | null
          closing_actual_amount: number | null
          closing_expected_amount: number | null
          created_at: string | null
          difference: number | null
          employee_id: string | null
          id: string
          initial_amount: number
          notes: string | null
          opened_at: string | null
          status: string | null
          terminal_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closing_actual_amount?: number | null
          closing_expected_amount?: number | null
          created_at?: string | null
          difference?: number | null
          employee_id?: string | null
          id?: string
          initial_amount?: number
          notes?: string | null
          opened_at?: string | null
          status?: string | null
          terminal_id?: string | null
          updated_at?: string | null
        }
        Update: {
          closed_at?: string | null
          closing_actual_amount?: number | null
          closing_expected_amount?: number | null
          created_at?: string | null
          difference?: number | null
          employee_id?: string | null
          id?: string
          initial_amount?: number
          notes?: string | null
          opened_at?: string | null
          status?: string | null
          terminal_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_register_sessions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_register_sessions_terminal_id_fkey"
            columns: ["terminal_id"]
            isOneToOne: false
            referencedRelation: "terminals"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          is_active: boolean | null
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      containers: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean | null
          name: string
          price: number | null
          sale_type: string
          scoop_capacity: number | null
          tare_weight: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          price?: number | null
          sale_type?: string
          scoop_capacity?: number | null
          tare_weight?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          price?: number | null
          sale_type?: string
          scoop_capacity?: number | null
          tare_weight?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          birth_date: string | null
          created_at: string | null
          email: string | null
          id: string
          is_active: boolean | null
          name: string
          notes: string | null
          phone: string | null
          total_orders: number | null
          total_spent: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          birth_date?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          notes?: string | null
          phone?: string | null
          total_orders?: number | null
          total_spent?: number | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          birth_date?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          notes?: string | null
          phone?: string | null
          total_orders?: number | null
          total_spent?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      employees: {
        Row: {
          auth_user_id: string | null
          created_at: string | null
          email: string | null
          hire_date: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          pin_code: string | null
          pin_hash: string | null
          pin_lookup_hash: string | null
          role: string | null
          salary: number | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          created_at?: string | null
          email?: string | null
          hire_date?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          pin_code?: string | null
          pin_hash?: string | null
          pin_lookup_hash?: string | null
          role?: string | null
          salary?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          auth_user_id?: string | null
          created_at?: string | null
          email?: string | null
          hire_date?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          pin_code?: string | null
          pin_hash?: string | null
          pin_lookup_hash?: string | null
          role?: string | null
          salary?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      ingredient_categories: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      ingredient_technical_profiles: {
        Row: {
          brand_product_name: string | null
          created_at: string | null
          data_status: string | null
          density_g_ml: number | null
          effective_pac_mode: string | null
          fat_pct: number | null
          id: string
          ingredient_id: string
          is_mix_ingredient: boolean | null
          lactose_pct: number | null
          manufacturer: string | null
          msnf_pct: number | null
          notes: string | null
          other_sugars_pct: number | null
          pac_factor: number | null
          pod_factor: number | null
          source: string | null
          sucrose_pct: number | null
          total_solids_pct: number | null
          updated_at: string | null
          validated_at: string | null
          validated_by: string | null
          water_pct: number | null
        }
        ComputedFields: never
        Insert: {
          brand_product_name?: string | null
          created_at?: string | null
          data_status?: string | null
          density_g_ml?: number | null
          effective_pac_mode?: string | null
          fat_pct?: number | null
          id?: string
          ingredient_id: string
          is_mix_ingredient?: boolean | null
          lactose_pct?: number | null
          manufacturer?: string | null
          msnf_pct?: number | null
          notes?: string | null
          other_sugars_pct?: number | null
          pac_factor?: number | null
          pod_factor?: number | null
          source?: string | null
          sucrose_pct?: number | null
          total_solids_pct?: number | null
          updated_at?: string | null
          validated_at?: string | null
          validated_by?: string | null
          water_pct?: number | null
        }
        Update: {
          brand_product_name?: string | null
          created_at?: string | null
          data_status?: string | null
          density_g_ml?: number | null
          effective_pac_mode?: string | null
          fat_pct?: number | null
          id?: string
          ingredient_id?: string
          is_mix_ingredient?: boolean | null
          lactose_pct?: number | null
          manufacturer?: string | null
          msnf_pct?: number | null
          notes?: string | null
          other_sugars_pct?: number | null
          pac_factor?: number | null
          pod_factor?: number | null
          source?: string | null
          sucrose_pct?: number | null
          total_solids_pct?: number | null
          updated_at?: string | null
          validated_at?: string | null
          validated_by?: string | null
          water_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ingredient_technical_profiles_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: true
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredient_technical_profiles_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: true
            referencedRelation: "v_low_stock_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredient_technical_profiles_validated_by_fkey"
            columns: ["validated_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredients: {
        Row: {
          category_id: string | null
          cost_per_unit: number
          created_at: string | null
          current_stock: number | null
          id: string
          is_active: boolean | null
          last_updated: string | null
          min_stock: number | null
          name: string
          supplier_id: string | null
          unit: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          cost_per_unit?: number
          created_at?: string | null
          current_stock?: number | null
          id?: string
          is_active?: boolean | null
          last_updated?: string | null
          min_stock?: number | null
          name: string
          supplier_id?: string | null
          unit: string
          updated_at?: string | null
        }
        Update: {
          category_id?: string | null
          cost_per_unit?: number
          created_at?: string | null
          current_stock?: number | null
          id?: string
          is_active?: boolean | null
          last_updated?: string | null
          min_stock?: number | null
          name?: string
          supplier_id?: string | null
          unit?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ingredients_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "ingredient_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingredients_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          cost_per_unit: number | null
          created_at: string | null
          employee_id: string | null
          id: string
          ingredient_id: string | null
          movement_date: string | null
          movement_type: string
          notes: string | null
          quantity: number
          reason: string | null
          total_cost: number | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          cost_per_unit?: number | null
          created_at?: string | null
          employee_id?: string | null
          id?: string
          ingredient_id?: string | null
          movement_date?: string | null
          movement_type: string
          notes?: string | null
          quantity: number
          reason?: string | null
          total_cost?: number | null
          unit: string
        }
        Update: {
          cost_per_unit?: number | null
          created_at?: string | null
          employee_id?: string | null
          id?: string
          ingredient_id?: string | null
          movement_date?: string | null
          movement_type?: string
          notes?: string | null
          quantity?: number
          reason?: string | null
          total_cost?: number | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "v_low_stock_ingredients"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_transactions: {
        Row: {
          balance_after: number
          created_at: string | null
          customer_id: string
          description: string | null
          expires_at: string | null
          id: string
          order_id: string | null
          points_amount: number
          type: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          created_at?: string | null
          customer_id: string
          description?: string | null
          expires_at?: string | null
          id?: string
          order_id?: string | null
          points_amount: number
          type: string
        }
        Update: {
          balance_after?: number
          created_at?: string | null
          customer_id?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          order_id?: string | null
          points_amount?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          container_id: string | null
          created_at: string | null
          gross_weight: number | null
          id: string
          net_weight: number | null
          notes: string | null
          options: Json | null
          order_id: string | null
          product_id: string | null
          quantity: number
          sale_type: string | null
          subtotal: number
          tare_weight: number | null
          unit_cost: number | null
          unit_price: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          container_id?: string | null
          created_at?: string | null
          gross_weight?: number | null
          id?: string
          net_weight?: number | null
          notes?: string | null
          options?: Json | null
          order_id?: string | null
          product_id?: string | null
          quantity: number
          sale_type?: string | null
          subtotal: number
          tare_weight?: number | null
          unit_cost?: number | null
          unit_price: number
          updated_at?: string | null
        }
        Update: {
          container_id?: string | null
          created_at?: string | null
          gross_weight?: number | null
          id?: string
          net_weight?: number | null
          notes?: string | null
          options?: Json | null
          order_id?: string | null
          product_id?: string | null
          quantity?: number
          sale_type?: string | null
          subtotal?: number
          tare_weight?: number | null
          unit_cost?: number | null
          unit_price?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_container_id_fkey"
            columns: ["container_id"]
            isOneToOne: false
            referencedRelation: "containers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
        ]
      }
      order_payments: {
        Row: {
          amount: number
          change_amount: number | null
          created_at: string | null
          id: string
          order_id: string
          payment_method: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          change_amount?: number | null
          created_at?: string | null
          id?: string
          order_id: string
          payment_method: string
        }
        Update: {
          amount?: number
          change_amount?: number | null
          created_at?: string | null
          id?: string
          order_id?: string
          payment_method?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string | null
          customer_id: string | null
          discount: number | null
          employee_id: string | null
          id: string
          idempotency_key: string | null
          notes: string | null
          order_date: string | null
          order_number: string | null
          payment_method: string | null
          session_id: string | null
          status: string | null
          subtotal: number | null
          terminal_id: string | null
          total: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          customer_id?: string | null
          discount?: number | null
          employee_id?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          order_date?: string | null
          order_number?: string | null
          payment_method?: string | null
          session_id?: string | null
          status?: string | null
          subtotal?: number | null
          terminal_id?: string | null
          total?: number | null
          updated_at?: string | null
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          customer_id?: string | null
          discount?: number | null
          employee_id?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          order_date?: string | null
          order_number?: string | null
          payment_method?: string | null
          session_id?: string | null
          status?: string | null
          subtotal?: number | null
          terminal_id?: string | null
          total?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_terminal_id_fkey"
            columns: ["terminal_id"]
            isOneToOne: false
            referencedRelation: "terminals"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_login_attempts: {
        Row: {
          attempted_at: string
          id: string
          scope_key: string
          success: boolean
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          scope_key: string
          success?: boolean
        }
        Update: {
          attempted_at?: string
          id?: string
          scope_key?: string
          success?: boolean
        }
        Relationships: []
      }
      pricing_rules: {
        Row: {
          base_price: number
          container_id: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          priority: number | null
          product_id: string | null
          sale_type: string
          scoop_count: number
          updated_at: string | null
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          base_price: number
          container_id?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          priority?: number | null
          product_id?: string | null
          sale_type?: string
          scoop_count?: number
          updated_at?: string | null
          valid_from?: string | null
          valid_until?: string | null
        }
        Update: {
          base_price?: number
          container_id?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          priority?: number | null
          product_id?: string | null
          sale_type?: string
          scoop_count?: number
          updated_at?: string | null
          valid_from?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_rules_container_id_fkey"
            columns: ["container_id"]
            isOneToOne: false
            referencedRelation: "containers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_rules_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
        ]
      }
      production_batches: {
        Row: {
          actual_cost: number | null
          batch_code: string
          completed_at: string | null
          created_at: string | null
          deviation_authorized: boolean | null
          deviation_authorized_by: string | null
          deviation_reason: string | null
          employee_id: string | null
          estimated_cost: number | null
          expires_at: string | null
          id: string
          loss_quantity: number | null
          notes: string | null
          planned_quantity: number
          produced_quantity: number | null
          product_id: string | null
          recipe_id: string
          started_at: string | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          actual_cost?: number | null
          batch_code: string
          completed_at?: string | null
          created_at?: string | null
          deviation_authorized?: boolean | null
          deviation_authorized_by?: string | null
          deviation_reason?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          expires_at?: string | null
          id?: string
          loss_quantity?: number | null
          notes?: string | null
          planned_quantity: number
          produced_quantity?: number | null
          product_id?: string | null
          recipe_id: string
          started_at?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          actual_cost?: number | null
          batch_code?: string
          completed_at?: string | null
          created_at?: string | null
          deviation_authorized?: boolean | null
          deviation_authorized_by?: string | null
          deviation_reason?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          expires_at?: string | null
          id?: string
          loss_quantity?: number | null
          notes?: string | null
          planned_quantity?: number
          produced_quantity?: number | null
          product_id?: string | null
          recipe_id?: string
          started_at?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_batches_deviation_authorized_by_fkey"
            columns: ["deviation_authorized_by"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "production_batches_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["recipe_id"]
          },
          {
            foreignKeyName: "production_batches_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["recipe_id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          created_at: string | null
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean | null
          is_flavor: boolean | null
          is_premium: boolean | null
          name: string
          premium_surcharge: number | null
          price: number
          sale_type: string | null
          stock_trackable: boolean | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_flavor?: boolean | null
          is_premium?: boolean | null
          name: string
          premium_surcharge?: number | null
          price?: number
          sale_type?: string | null
          stock_trackable?: boolean | null
          updated_at?: string | null
        }
        Update: {
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_flavor?: boolean | null
          is_premium?: boolean | null
          name?: string
          premium_surcharge?: number | null
          price?: number
          sale_type?: string | null
          stock_trackable?: boolean | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_items: {
        Row: {
          cost: number | null
          created_at: string | null
          display_order: number | null
          id: string
          ingredient_id: string | null
          is_closing_ingredient: boolean | null
          quantity: number
          recipe_id: string | null
          unit: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cost?: number | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          ingredient_id?: string | null
          is_closing_ingredient?: boolean | null
          quantity: number
          recipe_id?: string | null
          unit: string
          updated_at?: string | null
        }
        Update: {
          cost?: number | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          ingredient_id?: string | null
          is_closing_ingredient?: boolean | null
          quantity?: number
          recipe_id?: string | null
          unit?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_items_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_items_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "v_low_stock_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_items_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_items_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["recipe_id"]
          },
          {
            foreignKeyName: "recipe_items_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["recipe_id"]
          },
        ]
      }
      recipes: {
        Row: {
          actual_mass_g: number | null
          average_scoop_weight_kg: number | null
          base_type: string | null
          calculated_metrics: Json | null
          created_at: string | null
          fat_tolerance_pct: number | null
          id: string
          is_active: boolean | null
          msnf_tolerance_pct: number | null
          name: string | null
          notes: string | null
          pac_tolerance: number | null
          pod_tolerance: number | null
          prep_time: number | null
          product_id: string | null
          recipe_type: string | null
          solids_tolerance_pct: number | null
          status: string | null
          sugar_tolerance_pct: number | null
          target_fat_pct: number | null
          target_msnf_pct: number | null
          target_pac: number | null
          target_pod: number | null
          target_sugar_pct: number | null
          target_total_solids_pct: number | null
          target_weight_g: number | null
          total_cost: number | null
          updated_at: string | null
          version: number | null
          yield: number
        }
        ComputedFields: never
        Insert: {
          actual_mass_g?: number | null
          average_scoop_weight_kg?: number | null
          base_type?: string | null
          calculated_metrics?: Json | null
          created_at?: string | null
          fat_tolerance_pct?: number | null
          id?: string
          is_active?: boolean | null
          msnf_tolerance_pct?: number | null
          name?: string | null
          notes?: string | null
          pac_tolerance?: number | null
          pod_tolerance?: number | null
          prep_time?: number | null
          product_id?: string | null
          recipe_type?: string | null
          solids_tolerance_pct?: number | null
          status?: string | null
          sugar_tolerance_pct?: number | null
          target_fat_pct?: number | null
          target_msnf_pct?: number | null
          target_pac?: number | null
          target_pod?: number | null
          target_sugar_pct?: number | null
          target_total_solids_pct?: number | null
          target_weight_g?: number | null
          total_cost?: number | null
          updated_at?: string | null
          version?: number | null
          yield?: number
        }
        Update: {
          actual_mass_g?: number | null
          average_scoop_weight_kg?: number | null
          base_type?: string | null
          calculated_metrics?: Json | null
          created_at?: string | null
          fat_tolerance_pct?: number | null
          id?: string
          is_active?: boolean | null
          msnf_tolerance_pct?: number | null
          name?: string | null
          notes?: string | null
          pac_tolerance?: number | null
          pod_tolerance?: number | null
          prep_time?: number | null
          product_id?: string | null
          recipe_type?: string | null
          solids_tolerance_pct?: number | null
          status?: string | null
          sugar_tolerance_pct?: number | null
          target_fat_pct?: number | null
          target_msnf_pct?: number | null
          target_pac?: number | null
          target_pod?: number | null
          target_sugar_pct?: number | null
          target_total_solids_pct?: number | null
          target_weight_g?: number | null
          total_cost?: number | null
          updated_at?: string | null
          version?: number | null
          yield?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
        ]
      }
      settings: {
        Row: {
          created_at: string | null
          data_type: string | null
          description: string | null
          id: string
          key: string
          updated_at: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          data_type?: string | null
          description?: string | null
          id?: string
          key: string
          updated_at?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string | null
          data_type?: string | null
          description?: string | null
          id?: string
          key?: string
          updated_at?: string | null
          value?: string | null
        }
        Relationships: []
      }
      stock_losses: {
        Row: {
          batch_id: string | null
          created_at: string | null
          employee_id: string | null
          estimated_cost: number | null
          id: string
          ingredient_id: string | null
          loss_type: string
          product_id: string | null
          quantity: number
          reason: string
          terminal_id: string | null
          tub_id: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          id?: string
          ingredient_id?: string | null
          loss_type: string
          product_id?: string | null
          quantity: number
          reason: string
          terminal_id?: string | null
          tub_id?: string | null
          unit: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string | null
          employee_id?: string | null
          estimated_cost?: number | null
          id?: string
          ingredient_id?: string | null
          loss_type?: string
          product_id?: string | null
          quantity?: number
          reason?: string
          terminal_id?: string | null
          tub_id?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_losses_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "v_low_stock_ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_losses_terminal_id_fkey"
            columns: ["terminal_id"]
            isOneToOne: false
            referencedRelation: "terminals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_losses_tub_id_fkey"
            columns: ["tub_id"]
            isOneToOne: false
            referencedRelation: "tubs"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_name: string | null
          created_at: string | null
          email: string | null
          id: string
          is_active: boolean | null
          name: string
          notes: string | null
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_name?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          contact_name?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      terminals: {
        Row: {
          code: string
          created_at: string | null
          id: string
          is_active: boolean | null
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name: string
        }
        Update: {
          code?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
        }
        Relationships: []
      }
      tub_reconciliations: {
        Row: {
          created_at: string | null
          difference_kg: number
          employee_id: string | null
          estimated_weight_kg: number
          id: string
          physical_weight_kg: number
          reason: string | null
          terminal_id: string | null
          tub_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          difference_kg: number
          employee_id?: string | null
          estimated_weight_kg: number
          id?: string
          physical_weight_kg: number
          reason?: string | null
          terminal_id?: string | null
          tub_id: string
        }
        Update: {
          created_at?: string | null
          difference_kg?: number
          employee_id?: string | null
          estimated_weight_kg?: number
          id?: string
          physical_weight_kg?: number
          reason?: string | null
          terminal_id?: string | null
          tub_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tub_reconciliations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tub_reconciliations_terminal_id_fkey"
            columns: ["terminal_id"]
            isOneToOne: false
            referencedRelation: "terminals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tub_reconciliations_tub_id_fkey"
            columns: ["tub_id"]
            isOneToOne: false
            referencedRelation: "tubs"
            referencedColumns: ["id"]
          },
        ]
      }
      tubs: {
        Row: {
          batch_id: string | null
          capacity_kg: number | null
          code: string
          created_at: string | null
          current_weight_kg: number | null
          flavor_product_id: string | null
          id: string
          qr_code: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          capacity_kg?: number | null
          code: string
          created_at?: string | null
          current_weight_kg?: number | null
          flavor_product_id?: string | null
          id?: string
          qr_code?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          batch_id?: string | null
          capacity_kg?: number | null
          code?: string
          created_at?: string | null
          current_weight_kg?: number | null
          flavor_product_id?: string | null
          id?: string
          qr_code?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tubs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tubs_flavor_product_id_fkey"
            columns: ["flavor_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tubs_flavor_product_id_fkey"
            columns: ["flavor_product_id"]
            isOneToOne: false
            referencedRelation: "v_products_with_cost"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tubs_flavor_product_id_fkey"
            columns: ["flavor_product_id"]
            isOneToOne: false
            referencedRelation: "v_recipes_detailed"
            referencedColumns: ["product_id"]
          },
        ]
      }
    }
    Views: {
      v_low_stock_ingredients: {
        Row: {
          category_name: string | null
          cost_per_unit: number | null
          current_stock: number | null
          id: string | null
          min_stock: number | null
          name: string | null
          supplier_email: string | null
          supplier_name: string | null
          supplier_phone: string | null
          unit: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_products_with_cost: {
        Row: {
          category_id: string | null
          category_name: string | null
          created_at: string | null
          id: string | null
          image_url: string | null
          is_active: boolean | null
          is_flavor: boolean | null
          is_premium: boolean | null
          margin_percentage: number | null
          name: string | null
          premium_surcharge: number | null
          price: number | null
          profit: number | null
          recipe_id: string | null
          sale_type: string | null
          stock_trackable: boolean | null
          total_cost: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recipes_detailed: {
        Row: {
          ingredients: Json | null
          prep_time: number | null
          product_id: string | null
          product_name: string | null
          recipe_id: string | null
          total_cost: number | null
          yield: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_sales_statistics: {
        Row: {
          average_order_value: number | null
          sale_date: string | null
          total_orders: number | null
          total_revenue: number | null
          unique_customers: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_cash_movement: {
        Args: {
          p_amount: number
          p_movement_type: string
          p_reason: string
          p_session_id: string
        }
        Returns: Json
      }
      admin_upsert_employee: {
        Args: {
          p_email?: string
          p_id?: string
          p_name?: string
          p_phone?: string
          p_pin?: string
          p_role?: string
          p_status?: string
        }
        Returns: Json
      }
      cancel_production_batch: {
        Args: { p_batch_id: string; p_reason?: string }
        Returns: Json
      }
      cancel_sale: {
        Args: { p_cancelled_by?: string; p_order_id: string; p_reason?: string }
        Returns: Json
      }
      close_cash_session: {
        Args: {
          p_closing_actual_amount: number
          p_notes?: string
          p_session_id: string
        }
        Returns: Json
      }
      complete_production_batch: {
        Args: {
          p_batch_id: string
          p_employee_id?: string
          p_loss_quantity?: number
          p_notes?: string
          p_produced_quantity: number
          p_tubs_count?: number
        }
        Returns: Json
      }
      convert_quantity_to_base_unit: {
        Args: {
          p_density?: number
          p_from_unit: string
          p_qty: number
          p_to_unit: string
        }
        Returns: number
      }
      current_employee_id: { Args: Record<PropertyKey, never>; Returns: string }
      current_employee_role: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      finalize_sale: { Args: { p_sale_payload: Json }; Returns: Json }
      get_cash_session_summary: {
        Args: { p_session_id: string }
        Returns: Json
      }
      get_my_employee_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          id: string
          name: string
          role: string
          status: string
        }[]
      }
      get_orders_for_export: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: Json
      }
      get_product_cost: { Args: { p_product_id: string }; Returns: number }
      get_product_margin: { Args: { p_product_id: string }; Returns: number }
      get_sales_report: {
        Args: {
          p_end_date?: string
          p_recent_limit?: number
          p_start_date?: string
          p_top_limit?: number
        }
        Returns: Json
      }
      has_any_role: { Args: { p_roles: string[] }; Returns: boolean }
      open_cash_session: {
        Args: {
          p_initial_amount: number
          p_notes?: string
          p_terminal_id: string
        }
        Returns: Json
      }
      reconcile_tub: {
        Args: {
          p_employee_id?: string
          p_physical_weight_kg: number
          p_reason?: string
          p_terminal_id?: string
          p_tub_id: string
        }
        Returns: Json
      }
      record_inventory_movement: {
        Args: {
          p_ingredient_id: string
          p_movement_type: string
          p_notes?: string
          p_quantity: number
          p_reason?: string
          p_unit?: string
        }
        Returns: Json
      }
      replace_recipe_items: {
        Args: { p_items: Json; p_recipe_id: string }
        Returns: Json
      }
      reset_atividade_heartbeat: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      search_customers: {
        Args: { p_limit?: number; p_query: string }
        Returns: Json
      }
      verify_employee_pin: {
        Args: { p_pin: string; p_scope_key?: string }
        Returns: Json
      }
      verify_manager_pin: { Args: { p_pin: string }; Returns: Json }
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
    Enums: {},
  },
} as const

