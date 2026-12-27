export type Locale = 'ru' | 'uk' | 'en';
export type ThemeMode = 'dark' | 'light';

export type PermissionScope = 'own' | 'location' | 'all';

export type ModuleKey =
  | 'Dashboard'
  | 'Employees'
  | 'DailyLogs'
  | 'Shifts'
  | 'Locations'
  | 'LocationAssignments'
  | 'Actions'
  | 'Assets'
  | 'Vacations'
  | 'Dictionaries'
  | 'AuditLog'
  | 'UsersRoles'
  | 'RolePermissions'
  | 'AdminPanel';

export type SheetName =
  | 'Employees'
  | 'Shifts'
  | 'Assets'
  | 'Vacations'
  | 'Dictionaries'
  | 'AuditLog'
  | 'UsersRoles'
  | 'Locations'
  | 'Actions'
  | 'DailyLogs'
  | 'RolePermissions'
  | 'LocationAssignments';

export interface BaseEntity {
  id: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
  isArchived: boolean;
}

export type EmployeeStatus = 'active' | 'vacation' | 'sick' | 'business_trip' | 'inactive' | 'dismissed';

export interface Employee extends BaseEntity {
  code: string;
  fullName: string;
  rank?: string;
  callsign?: string;
  birthDate?: string;
  email: string;
  phone: string;
  departmentId: string;
  roleTitle: string;
  managerId: string;
  status: EmployeeStatus;
  hireDate: string;
  tags: string; // comma-separated
  notes: string;
  allowedLocationIds: string; // comma-separated IDs or '*'
  pinCode?: string;
}

export type ShiftType = 'day' | 'night' | 'remote' | 'vacation' | 'sick' | 'business_trip' | 'day_off';
export type ShiftStatus = 'planned' | 'confirmed' | 'completed' | 'cancelled';

export interface Shift extends BaseEntity {
  employeeId: string;
  date: string; // YYYY-MM-DD
  shiftType: string;
  plannedHours: number;
  actualHours: number;
  status: ShiftStatus;
  locationId?: string;
  note: string;
}

export type AssetStatus = 'assigned' | 'returned' | 'maintenance' | 'lost';
export type AssetCondition = 'new' | 'good' | 'fair' | 'damaged';

export interface Asset extends BaseEntity {
  employeeId: string;
  issuedById?: string;
  receivedById?: string;
  locationId?: string;
  assetName: string;
  category: string;
  serialNumber: string;
  quantity?: number;
  unit?: AssetUnit;
  assignedAt: string;
  returnedAt: string;
  condition: AssetCondition;
  status: AssetStatus;
}

export type VacationType = 'annual' | 'unpaid' | 'study' | 'additional' | 'other';
export type VacationStatus = 'planned' | 'approved' | 'active' | 'completed' | 'cancelled';

export interface Vacation extends BaseEntity {
  employeeId: string;
  vacationType: VacationType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  daysCount: number;
  status: VacationStatus;
  note: string;
}

export type DictType = 'department' | 'roleTitle' | 'rank' | 'assetCategory' | 'vacationType' | 'actionCategory' | 'shiftType' | 'locationType';
export type AssetUnit = 'pcs' | 'l' | 'kg' | 'm';

export interface DictionaryItem extends BaseEntity {
  dictType: DictType;
  key: string;
  label: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  defaultHours?: number;
  unit?: AssetUnit;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  entityType: SheetName | 'Settings' | 'Sync';
  entityId: string;
  action: 'create' | 'update' | 'archive' | 'restore' | 'delete' | 'batch_update' | 'conflict_resolved' | 'sync';
  beforeJson: string;
  afterJson: string;
}

export interface UserRole extends BaseEntity {
  employeeId: string;
  email: string;
  systemRole: string; // roleKey e.g. 'admin', 'manager', 'employee', 'viewer', or custom
  allowedModules: string; // '*' or comma-separated ModuleKey
  allowedLocationIds: string; // '*' or comma-separated location IDs
  isActive: boolean;
}

export type LocationStatus = 'active' | 'in_development' | 'inactive';
export type DefaultLocationType = 'workshop' | 'warehouse' | 'office' | 'field' | 'remote';
export type LocationType = string;

export interface LocationItem extends BaseEntity {
  code: string;
  name: string;
  type: LocationType;
  status: LocationStatus;
  address: string;
  description: string;
  managerId: string;
  allowedActionIds: string; // '*' or comma-separated action IDs
}

export interface ActionItem extends BaseEntity {
  code: string;
  name: string;
  category: string;
  color: string;
  requiresComment: boolean;
  isActive: boolean;
  notes: string;
  defaultHours?: number;
}

export type DailyLogStatus = 'in_progress' | 'completed';

export interface DailyLog extends BaseEntity {
  date: string; // YYYY-MM-DD
  employeeId: string;
  locationId: string;
  actionId: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  hours: number;
  status: DailyLogStatus;
  comment: string;
}

export type AssignmentStatus = 'active' | 'planned' | 'completed';

export interface LocationAssignment extends BaseEntity {
  locationId: string;
  employeeId: string;
  roleOrAction: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD or '' for open-ended
  status: AssignmentStatus;
  note: string;
}

export interface RolePermission extends BaseEntity {
  roleKey: string;
  roleName: string;
  moduleKey: ModuleKey;
  scope: PermissionScope;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canArchive: boolean;
  canExport: boolean;
  canManage: boolean;
}

export interface DatabaseState {
  Employees: Employee[];
  Shifts: Shift[];
  Assets: Asset[];
  Vacations: Vacation[];
  Dictionaries: DictionaryItem[];
  AuditLog: AuditLogEntry[];
  UsersRoles: UserRole[];
  Locations: LocationItem[];
  Actions: ActionItem[];
  DailyLogs: DailyLog[];
  RolePermissions: RolePermission[];
  LocationAssignments: LocationAssignment[];
}

export interface ModuleManifest {
  id: string;
  nameKey: string;
  defaultName: string;
  icon: string;
  route: string;
  sheetName?: SheetName;
  schemaColumns: string[];
  permissions: ModuleKey[];
  core?: boolean;
  defaultEnabled: boolean;
}

export type SyncMode = 'mock' | 'apps_script' | 'google_drive';

export type SyncStatusType = 'synced' | 'syncing' | 'queued' | 'error';

export interface OutboxOp {
  id: string;
  sheet: SheetName;
  entityId: string;
  opType: 'upsert' | 'archive' | 'append' | 'delete';
  payload: Record<string, unknown>;
  previous?: Record<string, unknown> | null;
  baseVersion: number;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface ConflictItem {
  id: string;
  sheet: SheetName;
  entityId: string;
  localRecord: Record<string, unknown>;
  remoteRecord: Record<string, unknown>;
  detectedAt: string;
}

export interface SyncState {
  status: SyncStatusType;
  lastSyncedAt: string | null;
  pendingCount: number;
  lastError: string | null;
  isOffline: boolean;
  conflicts: ConflictItem[];
}

export type ProjectSheetKey = 'users' | 'maino' | 'vacation' | 'work' | 'loc';

export interface ProjectSheetsConfig {
  folderName: string;
  folderId: string;
  autoSync: boolean;
  sheetIds: Partial<Record<ProjectSheetKey, string>>;
  sheetUrls: Partial<Record<ProjectSheetKey, string>>;
  sheetTabTitles: Partial<Record<ProjectSheetKey, string>>;
  lastSyncedAt?: string;
}

export interface AppSettings {
  syncMode: SyncMode;
  folderName: string;
  folderId: string;
  spreadsheetId: string;
  driveFileId?: string;
  appsScriptUrl: string;
  pollingIntervalSec: number;
  simulatedLatencyMs: number;
  simulateOffline: boolean;
  enabledModules: Record<string, boolean>;
  columnMappings: Partial<Record<SheetName, Record<string, string>>>;
  locale: Locale;
  theme: ThemeMode;
  projectSheets?: ProjectSheetsConfig;
}

export interface CurrentSession {
  employeeId: string;
  email: string;
  fullName: string;
  roleKey: string;
  roleName: string;
  allowedLocationIds: string;
}

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}
