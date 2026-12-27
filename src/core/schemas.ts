import { z } from 'zod';
import { SheetName } from './types';

const baseFields = {
  id: z.string().min(1),
  version: z.number().int().min(1),
  updatedAt: z.string().min(1),
  updatedBy: z.string().min(1),
  isArchived: z.boolean(),
};

export const employeeSchema = z.object({
  ...baseFields,
  code: z.string().optional(),
  fullName: z.string().min(2, 'Введіть ПІБ'),
  rank: z.string().optional(),
  callsign: z.string().optional(),
  birthDate: z.string().optional(),
  email: z.string().email('Некоректний email').or(z.literal('')),
  phone: z.string(),
  departmentId: z.string(),
  roleTitle: z.string(),
  managerId: z.string(),
  status: z.enum(['active', 'vacation', 'sick', 'business_trip', 'inactive', 'dismissed']),
  hireDate: z.string(),
  tags: z.string(),
  notes: z.string(),
  allowedLocationIds: z.string(),
  pinCode: z.string().optional(),
});

export const shiftSchema = z.object({
  ...baseFields,
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftType: z.string().min(1, 'Оберіть вид зайнятості'),
  plannedHours: z.number().min(0).max(24),
  actualHours: z.number().min(0).max(24),
  status: z.enum(['planned', 'confirmed', 'completed', 'cancelled']),
  locationId: z.string().optional(),
  note: z.string(),
});

export const assetSchema = z.object({
  ...baseFields,
  employeeId: z.string(),
  issuedById: z.string().optional(),
  receivedById: z.string().optional(),
  locationId: z.string().optional(),
  assetName: z.string().min(2, 'Вкажіть назву'),
  category: z.string().min(1),
  serialNumber: z.string(),
  assignedAt: z.string(),
  returnedAt: z.string(),
  condition: z.enum(['new', 'good', 'fair', 'damaged']),
  status: z.enum(['assigned', 'returned', 'maintenance', 'lost']),
});

export const vacationSchema = z.object({
  ...baseFields,
  employeeId: z.string().min(1),
  vacationType: z.enum(['annual', 'unpaid', 'study', 'additional', 'other']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Вкажіть дату початку'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Вкажіть дату закінчення'),
  daysCount: z.number().int().min(1),
  status: z.enum(['planned', 'approved', 'active', 'completed', 'cancelled']),
  note: z.string(),
});

export const dictionarySchema = z.object({
  ...baseFields,
  dictType: z.enum(['department', 'roleTitle', 'rank', 'assetCategory', 'vacationType', 'actionCategory', 'shiftType', 'locationType']),
  key: z.string().min(1),
  label: z.string().min(1),
  color: z.string(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  defaultHours: z.number().min(0).max(24).optional(),
  unit: z.enum(['pcs', 'l', 'kg', 'm']).optional(),
});

export const auditLogSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  actorEmail: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  action: z.enum(['create', 'update', 'archive', 'restore', 'delete', 'batch_update', 'conflict_resolved', 'sync']),
  beforeJson: z.string(),
  afterJson: z.string(),
});

export const userRoleSchema = z.object({
  ...baseFields,
  employeeId: z.string().min(1),
  email: z.string().min(1),
  systemRole: z.string().min(1),
  allowedModules: z.string(),
  allowedLocationIds: z.string(),
  isActive: z.boolean(),
});

export const locationSchema = z.object({
  ...baseFields,
  code: z.string().optional(),
  name: z.string().min(2, 'Вкажіть назву локації'),
  type: z.string().min(1, "Оберіть тип об'єкта").max(128),
  status: z.enum(['active', 'in_development', 'inactive']),
  address: z.string(),
  description: z.string(),
  managerId: z.string(),
  allowedActionIds: z.string(),
});

export const actionSchema = z.object({
  ...baseFields,
  code: z.string().optional(),
  name: z.string().min(2, 'Вкажіть назву дії'),
  category: z.string(),
  color: z.string(),
  requiresComment: z.boolean(),
  isActive: z.boolean(),
  notes: z.string(),
  defaultHours: z.number().min(0).max(24).optional(),
});

export const dailyLogSchema = z.object({
  ...baseFields,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  employeeId: z.string().min(1),
  locationId: z.string().min(1),
  actionId: z.string().min(1),
  startTime: z.string(),
  endTime: z.string(),
  hours: z.number().min(0).max(24),
  status: z.enum(['in_progress', 'completed']),
  comment: z.string(),
});

export const rolePermissionSchema = z.object({
  ...baseFields,
  roleKey: z.string().min(1),
  roleName: z.string().min(1),
  moduleKey: z.enum([
    'Dashboard',
    'Employees',
    'DailyLogs',
    'Shifts',
    'Locations',
    'LocationAssignments',
    'Actions',
    'Assets',
    'Vacations',
    'Dictionaries',
    'AuditLog',
    'UsersRoles',
    'RolePermissions',
    'AdminPanel',
  ]),
  scope: z.enum(['own', 'location', 'all']),
  canView: z.boolean(),
  canCreate: z.boolean(),
  canEdit: z.boolean(),
  canArchive: z.boolean(),
  canExport: z.boolean(),
  canManage: z.boolean(),
});

export const locationAssignmentSchema = z.object({
  ...baseFields,
  locationId: z.string().min(1),
  employeeId: z.string().min(1),
  roleOrAction: z.string(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string(),
  status: z.enum(['active', 'planned', 'completed']),
  note: z.string(),
});

export const SHEET_SCHEMAS: Record<SheetName, z.ZodTypeAny> = {
  Employees: employeeSchema,
  Shifts: shiftSchema,
  Assets: assetSchema,
  Vacations: vacationSchema,
  Dictionaries: dictionarySchema,
  AuditLog: auditLogSchema,
  UsersRoles: userRoleSchema,
  Locations: locationSchema,
  Actions: actionSchema,
  DailyLogs: dailyLogSchema,
  RolePermissions: rolePermissionSchema,
  LocationAssignments: locationAssignmentSchema,
};

export const SHEET_COLUMNS: Record<SheetName, string[]> = {
  Employees: ['id', 'code', 'fullName', 'rank', 'callsign', 'birthDate', 'email', 'phone', 'departmentId', 'roleTitle', 'managerId', 'status', 'hireDate', 'tags', 'notes', 'allowedLocationIds', 'pinCode', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Shifts: ['id', 'employeeId', 'date', 'shiftType', 'plannedHours', 'actualHours', 'status', 'locationId', 'note', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Assets: ['id', 'employeeId', 'issuedById', 'receivedById', 'locationId', 'assetName', 'category', 'serialNumber', 'assignedAt', 'returnedAt', 'condition', 'status', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Vacations: ['id', 'employeeId', 'vacationType', 'startDate', 'endDate', 'daysCount', 'status', 'note', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Dictionaries: ['id', 'dictType', 'key', 'label', 'color', 'sortOrder', 'isActive', 'unit', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  AuditLog: ['id', 'timestamp', 'actorEmail', 'entityType', 'entityId', 'action', 'beforeJson', 'afterJson'],
  UsersRoles: ['id', 'employeeId', 'email', 'systemRole', 'allowedModules', 'allowedLocationIds', 'isActive', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Locations: ['id', 'code', 'name', 'type', 'status', 'address', 'description', 'managerId', 'allowedActionIds', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  Actions: ['id', 'code', 'name', 'category', 'color', 'requiresComment', 'isActive', 'notes', 'defaultHours', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  DailyLogs: ['id', 'date', 'employeeId', 'locationId', 'actionId', 'startTime', 'endTime', 'hours', 'status', 'comment', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  RolePermissions: ['id', 'roleKey', 'roleName', 'moduleKey', 'scope', 'canView', 'canCreate', 'canEdit', 'canArchive', 'canExport', 'canManage', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
  LocationAssignments: ['id', 'locationId', 'employeeId', 'roleOrAction', 'startDate', 'endDate', 'status', 'note', 'version', 'updatedAt', 'updatedBy', 'isArchived'],
};

export function validateRecord<T>(sheet: SheetName, record: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const schema = SHEET_SCHEMAS[sheet];
  const parsed = schema.safeParse(record);
  if (parsed.success) {
    return { ok: true, data: parsed.data as T };
  }
  const first = parsed.error.issues[0];
  return { ok: false, error: first ? `${first.path.join('.')}: ${first.message}` : 'Помилка валідації схеми' };
}
