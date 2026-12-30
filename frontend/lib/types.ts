export type ListMeta = {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
};

export type PaginatedResponse<T> = {
  data: T[];
  meta: ListMeta;
};

export type StatusValue =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'LOCKED'
  | 'DRAFT'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'CANCELLED'
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'CLOSED'
  | 'UNPAID'
  | 'PARTIAL'
  | 'PAID';

export type ResourceField =
  | {
      name: string;
      label: string;
      type: 'text' | 'email' | 'password' | 'number' | 'date' | 'textarea';
      required?: boolean;
      placeholder?: string;
    }
  | {
      name: string;
      label: string;
      type: 'select';
      required?: boolean;
      options: Array<{ label: string; value: string }>;
    }
  | {
      name: string;
      label: string;
      type: 'reference';
      required?: boolean;
      placeholder?: string;
      optionsPath: string;
      optionLabelKeys: string[];
      optionValueKey?: string;
      queryParams?: Record<string, string>;
      pageSize?: number;
      multiple?: boolean;
      loadFrom?: string;
      loadValueKey?: string;
    };

export type ResourceAction = 'approve' | 'cancel';

export type PermissionAction = 'view' | 'create' | 'approve' | 'cancel' | 'export' | 'print';

export type ResourceConfig = {
  key: string;
  label: string;
  singularLabel: string;
  path: string;
  apiPath: string;
  importPath?: string;
  importLabel?: string;
  type: 'master' | 'transaction' | 'operational';
  columns: Array<{ key: string; label: string; isStatus?: boolean }>;
  fields: ResourceField[];
  searchPlaceholder: string;
  supportsStatus?: boolean;
  detailFields?: Array<{ key: string; label: string; isStatus?: boolean }>;
  actions?: ResourceAction[];
  permissionPrefix?: string;
  printFriendly?: boolean;
  exportable?: boolean;
  lineLabel?: string;
  lineFields?: ResourceField[];
};

export type ReportConfig = {
  key: string;
  label: string;
  path: string;
  apiPath: string;
  description: string;
  columns: Array<{ key: string; label: string; isStatus?: boolean }>;
  searchPlaceholder: string;
  exportable?: boolean;
};
