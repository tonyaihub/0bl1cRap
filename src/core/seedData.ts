import {
  ActionItem,
  Asset,
  AuditLogEntry,
  DailyLog,
  DatabaseState,
  DictionaryItem,
  Employee,
  LocationAssignment,
  LocationItem,
  ModuleKey,
  PermissionScope,
  RolePermission,
  Shift,
  Vacation,
  UserRole,
} from './types';
import { addDaysIso, nowIso, todayIso } from './utils';

const BASE_MODULES: ModuleKey[] = [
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
];

function makeBase(updatedBy = 'admin@staffsystem.local', updatedAt?: string) {
  return {
    version: 1,
    updatedAt: updatedAt ?? nowIso(),
    updatedBy,
    isArchived: false,
  };
}

function buildRolePermissions(): RolePermission[] {
  const perms: RolePermission[] = [];
  const addRole = (
    roleKey: string,
    roleName: string,
    fn: (m: ModuleKey) => {
      scope: PermissionScope;
      v: boolean;
      c: boolean;
      e: boolean;
      a: boolean;
      ex: boolean;
      mg: boolean;
    }
  ) => {
    for (const moduleKey of BASE_MODULES) {
      const f = fn(moduleKey);
      perms.push({
        id: `rp-${roleKey}-${moduleKey}`,
        roleKey,
        roleName,
        moduleKey,
        scope: f.scope,
        canView: f.v,
        canCreate: f.c,
        canEdit: f.e,
        canArchive: f.a,
        canExport: f.ex,
        canManage: f.mg,
        ...makeBase(),
      });
    }
  };

  addRole('admin', 'Адміністратор', () => ({
    scope: 'all',
    v: true,
    c: true,
    e: true,
    a: true,
    ex: true,
    mg: true,
  }));

  addRole('manager', 'Керівник', (m) => {
    if (m === 'AdminPanel' || m === 'RolePermissions' || m === 'UsersRoles') {
      return { scope: 'location', v: false, c: false, e: false, a: false, ex: false, mg: false };
    }
    if (m === 'Dictionaries') {
      return { scope: 'all', v: true, c: false, e: false, a: false, ex: false, mg: false };
    }
    if (m === 'AuditLog') {
      return { scope: 'location', v: true, c: false, e: false, a: false, ex: true, mg: false };
    }
    return { scope: 'location', v: true, c: true, e: true, a: false, ex: true, mg: false };
  });

  addRole('hr', 'HR-фахівець', (m) => {
    if (m === 'AdminPanel' || m === 'RolePermissions') {
      return { scope: 'all', v: false, c: false, e: false, a: false, ex: false, mg: false };
    }
    if (m === 'Employees' || m === 'Vacations' || m === 'Shifts' || m === 'Dictionaries') {
      return { scope: 'all', v: true, c: true, e: true, a: true, ex: true, mg: false };
    }
    if (m === 'Dashboard' || m === 'Locations' || m === 'LocationAssignments' || m === 'DailyLogs' || m === 'Assets' || m === 'Actions') {
      return { scope: 'all', v: true, c: true, e: true, a: false, ex: true, mg: false };
    }
    if (m === 'AuditLog' || m === 'UsersRoles') {
      return { scope: 'all', v: true, c: false, e: false, a: false, ex: true, mg: false };
    }
    return { scope: 'all', v: true, c: false, e: false, a: false, ex: false, mg: false };
  });

  addRole('employee', 'Співробітник', (m) => {
    if (m === 'DailyLogs') {
      return { scope: 'own', v: true, c: true, e: true, a: false, ex: false, mg: false };
    }
    if (m === 'Dashboard' || m === 'Shifts' || m === 'Assets' || m === 'Vacations' || m === 'Locations' || m === 'Actions') {
      return { scope: 'own', v: true, c: false, e: false, a: false, ex: false, mg: false };
    }
    return { scope: 'own', v: false, c: false, e: false, a: false, ex: false, mg: false };
  });

  addRole('viewer', 'Аудитор', (m) => {
    if (m === 'AdminPanel' || m === 'RolePermissions' || m === 'UsersRoles') {
      return { scope: 'all', v: false, c: false, e: false, a: false, ex: false, mg: false };
    }
    return { scope: 'all', v: true, c: false, e: false, a: false, ex: true, mg: false };
  });

  return perms;
}

export function createSeedDatabase(): DatabaseState {
  const today = todayIso();

  const dictionaries: DictionaryItem[] = [
    { id: 'dep-prod', dictType: 'department', key: 'prod', label: 'Виробництво', color: 'indigo', sortOrder: 1, isActive: true, ...makeBase() },
    { id: 'dep-log', dictType: 'department', key: 'logistics', label: 'Логістика і склад', color: 'sky', sortOrder: 2, isActive: true, ...makeBase() },
    { id: 'dep-qa', dictType: 'department', key: 'qa', label: 'Контроль якості', color: 'emerald', sortOrder: 3, isActive: true, ...makeBase() },
    { id: 'dep-serv', dictType: 'department', key: 'service', label: 'Виїзний сервіс', color: 'amber', sortOrder: 4, isActive: true, ...makeBase() },
    { id: 'dep-eng', dictType: 'department', key: 'engineering', label: 'Інженерія та ТО', color: 'teal', sortOrder: 5, isActive: true, ...makeBase() },
    { id: 'dep-ops', dictType: 'department', key: 'ops', label: 'Адміністрація', color: 'slate', sortOrder: 6, isActive: true, ...makeBase() },

    { id: 'tag-lead', dictType: 'tag', key: 'brigadier', label: 'Бригадир', color: 'indigo', sortOrder: 1, isActive: true, ...makeBase() },
    { id: 'tag-forklift', dictType: 'tag', key: 'forklift', label: 'Водій навантажувача', color: 'amber', sortOrder: 2, isActive: true, ...makeBase() },
    { id: 'tag-electro', dictType: 'tag', key: 'electro', label: 'Електродопуск', color: 'emerald', sortOrder: 3, isActive: true, ...makeBase() },
    { id: 'tag-high', dictType: 'tag', key: 'height', label: 'Висотні роботи', color: 'sky', sortOrder: 4, isActive: true, ...makeBase() },
    { id: 'tag-new', dictType: 'tag', key: 'trainee', label: 'Стажер', color: 'slate', sortOrder: 5, isActive: true, ...makeBase() },

    { id: 'ac-1', dictType: 'assetCategory', key: 'laptop', label: 'Ноутбуки та планшети', color: 'indigo', sortOrder: 1, isActive: true, unit: 'pcs', ...makeBase() },
    { id: 'ac-2', dictType: 'assetCategory', key: 'tool', label: 'Електроінструмент', color: 'amber', sortOrder: 2, isActive: true, unit: 'pcs', ...makeBase() },
    { id: 'ac-3', dictType: 'assetCategory', key: 'ppe', label: 'ЗІЗ та спецодяг', color: 'emerald', sortOrder: 3, isActive: true, unit: 'pcs', ...makeBase() },
    { id: 'ac-4', dictType: 'assetCategory', key: 'access', label: 'Перепустки та ключі', color: 'sky', sortOrder: 4, isActive: true, unit: 'pcs', ...makeBase() },

    { id: 'vt-1', dictType: 'vacationType', key: 'annual', label: 'Щорічна оплачувана', color: 'emerald', sortOrder: 1, isActive: true, ...makeBase() },
    { id: 'vt-2', dictType: 'vacationType', key: 'unpaid', label: 'Без збереження', color: 'amber', sortOrder: 2, isActive: true, ...makeBase() },
    { id: 'vt-3', dictType: 'vacationType', key: 'study', label: 'Навчальна', color: 'sky', sortOrder: 3, isActive: true, ...makeBase() },
    { id: 'vt-4', dictType: 'vacationType', key: 'additional', label: 'Додаткова', color: 'indigo', sortOrder: 4, isActive: true, ...makeBase() },
    { id: 'vt-5', dictType: 'vacationType', key: 'other', label: 'Інша', color: 'slate', sortOrder: 5, isActive: true, ...makeBase() },

    { id: 'actcat-1', dictType: 'actionCategory', key: 'production', label: 'Виробництво', color: 'indigo', sortOrder: 1, isActive: true, ...makeBase() },
    { id: 'actcat-2', dictType: 'actionCategory', key: 'logistics', label: 'Склад', color: 'sky', sortOrder: 2, isActive: true, ...makeBase() },
    { id: 'actcat-3', dictType: 'actionCategory', key: 'quality', label: 'Якість', color: 'emerald', sortOrder: 3, isActive: true, ...makeBase() },
    { id: 'actcat-4', dictType: 'actionCategory', key: 'service', label: 'Сервіс', color: 'amber', sortOrder: 4, isActive: true, ...makeBase() },

    { id: 'sht-day', dictType: 'shiftType', key: 'day', label: 'Денна зміна', color: 'emerald', sortOrder: 1, isActive: true, defaultHours: 8, ...makeBase() },
    { id: 'sht-night', dictType: 'shiftType', key: 'night', label: 'Нічна зміна', color: 'indigo', sortOrder: 2, isActive: true, defaultHours: 8, ...makeBase() },
    { id: 'sht-remote', dictType: 'shiftType', key: 'remote', label: 'Дистанційно', color: 'sky', sortOrder: 3, isActive: true, defaultHours: 8, ...makeBase() },
    { id: 'sht-vacation', dictType: 'shiftType', key: 'vacation', label: 'Відпустка', color: 'amber', sortOrder: 4, isActive: true, defaultHours: 0, ...makeBase() },
    { id: 'sht-sick', dictType: 'shiftType', key: 'sick', label: 'Лікарняний', color: 'rose', sortOrder: 5, isActive: true, defaultHours: 0, ...makeBase() },
    { id: 'sht-trip', dictType: 'shiftType', key: 'business_trip', label: 'Відрядження', color: 'teal', sortOrder: 6, isActive: true, defaultHours: 8, ...makeBase() },
    { id: 'sht-off', dictType: 'shiftType', key: 'day_off', label: 'Вихідний', color: 'slate', sortOrder: 7, isActive: true, defaultHours: 0, ...makeBase() },
  ];

  const actions: ActionItem[] = [
    { id: 'act-assembly', code: 'ASM', name: 'Збирання вузлів', category: 'Виробництво', color: 'indigo', requiresComment: false, isActive: true, notes: 'Збирання серійних і замовних вузлів за техкартою', ...makeBase() },
    { id: 'act-qa', code: 'QA', name: 'Контроль якості', category: 'Якість', color: 'emerald', requiresComment: true, isActive: true, notes: 'Перевірка ВТК із фіксацією зауважень', ...makeBase() },
    { id: 'act-loading', code: 'LDG', name: 'Завантаження і розвантаження', category: 'Склад', color: 'sky', requiresComment: false, isActive: true, notes: 'Приймання і відвантаження палет', ...makeBase() },
    { id: 'act-inventory', code: 'INV', name: 'Інвентаризація', category: 'Склад', color: 'teal', requiresComment: true, isActive: true, notes: 'Перерахунок залишків і звірка з ТЗД', ...makeBase() },
    { id: 'act-client', code: 'FLD', name: 'Виїзд до клієнта', category: 'Сервіс', color: 'amber', requiresComment: true, isActive: true, notes: 'Пусконалагодження або гарантійне обслуговування', ...makeBase() },
    { id: 'act-duty', code: 'DTY', name: 'Чергування', category: 'Виробництво', color: 'slate', requiresComment: false, isActive: true, notes: 'Змінне чергування та моніторинг лінії', ...makeBase() },
    { id: 'act-maint', code: 'MNT', name: 'Обслуговування обладнання', category: 'Сервіс', color: 'rose', requiresComment: true, isActive: true, notes: 'Плановий ППР і заміна витратних матеріалів', ...makeBase() },
    { id: 'act-pack', code: 'PCK', name: 'Пакування і маркування', category: 'Склад', color: 'sky', requiresComment: false, isActive: true, notes: 'Фінальне пакування і друк етикеток', ...makeBase() },
    { id: 'act-setup', code: 'STP', name: 'Налаштування дільниці', category: 'Виробництво', color: 'amber', requiresComment: true, isActive: true, notes: 'Підготовка і запуск нових робочих місць', ...makeBase() },
  ];

  const employees: Employee[] = [
    { id: 'emp-01', code: 'T-001', fullName: 'Соколов Олексій Петрович', email: 'admin@staffsystem.local', phone: '+380 (67) 401-22-10', departmentId: 'dep-ops', roleTitle: 'Операційний директор', managerId: '', status: 'active', hireDate: '2021-03-15', tags: 'Бригадир', notes: "Повний доступ до всіх об'єктів", allowedLocationIds: '*', pinCode: '1001', ...makeBase() },
    { id: 'emp-02', code: 'T-002', fullName: 'Морозова Олена Сергіївна', email: 'e.morozova@staffsystem.local', phone: '+380 (67) 512-30-44', departmentId: 'dep-prod', roleTitle: 'Начальник цеху №1', managerId: 'emp-01', status: 'active', hireDate: '2021-06-01', tags: 'Бригадир, Електродопуск', notes: 'Відповідальна за головну складальну дільницю', allowedLocationIds: 'loc-1,loc-2,loc-5', pinCode: '1002', ...makeBase() },
    { id: 'emp-03', code: 'T-003', fullName: 'Волков Дмитро Ігорович', email: 'd.volkov@staffsystem.local', phone: '+380 (63) 741-19-82', departmentId: 'dep-log', roleTitle: 'Керівник складу', managerId: 'emp-01', status: 'active', hireDate: '2022-01-12', tags: 'Водій навантажувача', notes: 'Курирує склад «Північ» та приймання', allowedLocationIds: 'loc-3,loc-6', pinCode: '1003', ...makeBase() },
    { id: 'emp-04', code: 'T-004', fullName: 'Лебедєва Анна Вікторівна', email: 'a.lebedeva@staffsystem.local', phone: '+380 (95) 338-05-11', departmentId: 'dep-ops', roleTitle: 'HR-менеджер', managerId: 'emp-01', status: 'active', hireDate: '2022-04-04', tags: '', notes: 'Ведення допусків, медоглядів і графіків', allowedLocationIds: '*', pinCode: '1004', ...makeBase() },
    { id: 'emp-05', code: 'T-005', fullName: 'Новіков Сергій Андрійович', email: 's.novikov@staffsystem.local', phone: '+380 (67) 602-88-91', departmentId: 'dep-prod', roleTitle: 'Старший складальник', managerId: 'emp-02', status: 'active', hireDate: '2022-05-19', tags: 'Бригадир, Електродопуск', notes: 'Основна лінія А', allowedLocationIds: 'loc-1,loc-2', pinCode: '2105', ...makeBase() },
    { id: 'emp-06', code: 'T-006', fullName: 'Кузнецова Марія Олегівна', email: 'm.kuznetsova@staffsystem.local', phone: '+380 (67) 911-45-30', departmentId: 'dep-qa', roleTitle: 'Інженер ВТК', managerId: 'emp-02', status: 'active', hireDate: '2022-08-22', tags: '', notes: 'Контроль готових партій', allowedLocationIds: 'loc-1,loc-2,loc-3', pinCode: '2106', ...makeBase() },
    { id: 'emp-07', code: 'T-007', fullName: 'Федоров Артем Миколайович', email: 'a.fedorov@staffsystem.local', phone: '+380 (50) 128-73-04', departmentId: 'dep-prod', roleTitle: 'Монтажник РЕА', managerId: 'emp-02', status: 'active', hireDate: '2023-02-01', tags: 'Електродопуск', notes: '', allowedLocationIds: 'loc-1,loc-2', pinCode: '2107', ...makeBase() },
    { id: 'emp-08', code: 'T-008', fullName: 'Петров Ігор Володимирович', email: 'i.petrov@staffsystem.local', phone: '+380 (67) 440-17-62', departmentId: 'dep-log', roleTitle: 'Комірник', managerId: 'emp-03', status: 'active', hireDate: '2023-03-14', tags: 'Водій навантажувача', notes: 'Сектор В — приймання', allowedLocationIds: 'loc-3', pinCode: '2108', ...makeBase() },
    { id: 'emp-09', code: 'T-009', fullName: 'Смирнова Ольга Дмитрівна', email: 'o.smirnova@staffsystem.local', phone: '+380 (93) 891-64-12', departmentId: 'dep-log', roleTitle: 'Комплектувальник', managerId: 'emp-03', status: 'active', hireDate: '2023-05-10', tags: '', notes: '', allowedLocationIds: 'loc-3,loc-6', pinCode: '2109', ...makeBase() },
    { id: 'emp-10', code: 'T-010', fullName: 'Попов Максим Юрійович', email: 'm.popov@staffsystem.local', phone: '+380 (98) 209-34-55', departmentId: 'dep-serv', roleTitle: 'Сервісний інженер', managerId: 'emp-01', status: 'active', hireDate: '2023-06-19', tags: 'Висотні роботи, Електродопуск', notes: 'Виїзди по центральному регіону', allowedLocationIds: 'loc-4,loc-1', pinCode: '2110', ...makeBase() },
    { id: 'emp-11', code: 'T-011', fullName: 'Васильєва Наталія Іванівна', email: 'n.vasilieva@staffsystem.local', phone: '+380 (67) 773-91-08', departmentId: 'dep-qa', roleTitle: 'Контролер якості', managerId: 'emp-06', status: 'active', hireDate: '2023-07-03', tags: '', notes: '', allowedLocationIds: 'loc-1,loc-3', pinCode: '2111', ...makeBase() },
    { id: 'emp-12', code: 'T-012', fullName: 'Зайцев Роман Сергійович', email: 'r.zaytsev@staffsystem.local', phone: '+380 (95) 510-28-49', departmentId: 'dep-eng', roleTitle: 'Інженер-механік', managerId: 'emp-01', status: 'active', hireDate: '2023-09-11', tags: 'Висотні роботи', notes: 'Пусконалагодження дільниці «Схід»', allowedLocationIds: 'loc-2,loc-5,loc-1', pinCode: '2112', ...makeBase() },
    { id: 'emp-13', code: 'T-013', fullName: 'Семенов Кирило Павлович', email: 'k.semenov@staffsystem.local', phone: '+380 (63) 611-40-77', departmentId: 'dep-prod', roleTitle: 'Складальник', managerId: 'emp-02', status: 'active', hireDate: '2024-01-15', tags: '', notes: '', allowedLocationIds: 'loc-1,loc-2', pinCode: '2113', ...makeBase() },
    { id: 'emp-14', code: 'T-014', fullName: 'Голубєва Дарія Олексіївна', email: 'd.golubeva@staffsystem.local', phone: '+380 (67) 304-59-21', departmentId: 'dep-ops', roleTitle: 'Координатор проєктів', managerId: 'emp-01', status: 'active', hireDate: '2024-02-05', tags: '', notes: 'Дистанційне планування', allowedLocationIds: 'loc-5,loc-6', pinCode: '2114', ...makeBase() },
    { id: 'emp-15', code: 'T-015', fullName: 'Виноградов Павло Денисович', email: 'p.vinogradov@staffsystem.local', phone: '+380 (67) 882-13-40', departmentId: 'dep-serv', roleTitle: 'Інженер ПНР', managerId: 'emp-10', status: 'active', hireDate: '2024-03-20', tags: 'Електродопуск, Висотні роботи', notes: '', allowedLocationIds: 'loc-4', pinCode: '2115', ...makeBase() },
    { id: 'emp-16', code: 'T-016', fullName: 'Богданов Єгор Михайлович', email: 'e.bogdanov@staffsystem.local', phone: '+380 (93) 419-76-03', departmentId: 'dep-log', roleTitle: 'Оператор навантажувача', managerId: 'emp-03', status: 'active', hireDate: '2024-04-08', tags: 'Водій навантажувача', notes: '', allowedLocationIds: 'loc-3', pinCode: '2116', ...makeBase() },
    { id: 'emp-17', code: 'T-017', fullName: 'Воробйова Вікторія Артурівна', email: 'v.vorobieva@staffsystem.local', phone: '+380 (67) 650-24-88', departmentId: 'dep-prod', roleTitle: 'Оператор лінії', managerId: 'emp-02', status: 'active', hireDate: '2024-05-12', tags: 'Стажер', notes: 'Проходить адаптацію на збиранні', allowedLocationIds: 'loc-1', pinCode: '2117', ...makeBase() },
    { id: 'emp-18', code: 'T-018', fullName: 'Філіппов Андрій Вікторович', email: 'a.filippov@staffsystem.local', phone: '+380 (63) 995-11-36', departmentId: 'dep-eng', roleTitle: 'Електрик-наладчик', managerId: 'emp-12', status: 'active', hireDate: '2024-06-17', tags: 'Електродопуск', notes: 'Вільний для перерозподілу', allowedLocationIds: 'loc-1,loc-2,loc-5', pinCode: '2118', ...makeBase() },
    { id: 'emp-19', code: 'T-019', fullName: 'Мартинова Катерина Сергіївна', email: 'e.martynova@staffsystem.local', phone: '+380 (95) 712-43-19', departmentId: 'dep-qa', roleTitle: 'Інженер із сертифікації', managerId: 'emp-06', status: 'vacation', hireDate: '2023-10-02', tags: '', notes: 'Щорічна оплачувана відпустка', allowedLocationIds: 'loc-5', pinCode: '2119', ...makeBase() },
    { id: 'emp-20', code: 'T-020', fullName: 'Орлов Владислав Олегович', email: 'v.orlov@staffsystem.local', phone: '+380 (98) 443-87-20', departmentId: 'dep-prod', roleTitle: 'Слюсар-складальник', managerId: 'emp-02', status: 'sick', hireDate: '2024-07-01', tags: '', notes: 'Лікарняний лист відкрито', allowedLocationIds: 'loc-1,loc-2', pinCode: '2120', ...makeBase() },
    { id: 'emp-21', code: 'T-021', fullName: 'Тарасова Світлана Геннадіївна', email: 's.tarasova@staffsystem.local', phone: '+380 (67) 288-56-90', departmentId: 'dep-log', roleTitle: 'Диспетчер логістики', managerId: 'emp-03', status: 'active', hireDate: '2024-08-19', tags: '', notes: 'Резерв зміни на склад', allowedLocationIds: 'loc-3,loc-5', pinCode: '2121', ...makeBase() },
    { id: 'emp-22', code: 'T-022', fullName: 'Мельников Денис Романович', email: 'd.melnikov@staffsystem.local', phone: '+380 (93) 301-74-65', departmentId: 'dep-serv', roleTitle: 'Технік виїзної групи', managerId: 'emp-10', status: 'business_trip', hireDate: '2024-09-02', tags: 'Висотні роботи', notes: 'Відрядження до Львова', allowedLocationIds: 'loc-4', pinCode: '2122', ...makeBase() },
    { id: 'emp-23', code: 'T-023', fullName: 'Ковальов Ілля Костянтинович', email: 'i.kovalev@staffsystem.local', phone: '+380 (50) 557-90-14', departmentId: 'dep-prod', roleTitle: 'Монтажник', managerId: 'emp-02', status: 'active', hireDate: '2024-10-10', tags: 'Стажер', notes: 'Очікує призначення на зміну', allowedLocationIds: 'loc-1,loc-2', pinCode: '2123', ...makeBase() },
    { id: 'emp-24', code: 'T-024', fullName: 'Нікітіна Поліна Дмитрівна', email: 'p.nikitina@staffsystem.local', phone: '+380 (67) 802-61-33', departmentId: 'dep-ops', roleTitle: 'Аудитор процесів', managerId: 'emp-01', status: 'active', hireDate: '2024-11-01', tags: '', notes: 'Внутрішній аудит і звітність', allowedLocationIds: '*', pinCode: '2124', ...makeBase() },
  ];

  const locations: LocationItem[] = [
    {
      id: 'loc-1',
      code: 'LOC-A1',
      name: 'Складальний цех №1',
      type: 'workshop',
      status: 'active',
      address: 'м. Київ, вул. Промислова, буд. 14, корп. А',
      description: 'Основна виробнича лінія збирання шаф автоматики та вузлів контролю. Працює у дві зміни з виділеним постом ВТК.',
      managerId: 'emp-02',
      allowedActionIds: 'act-assembly,act-qa,act-duty,act-maint',
      ...makeBase(),
    },
    {
      id: 'loc-2',
      code: 'LOC-A2',
      name: 'Дільниця «Схід» (Лінія Б)',
      type: 'workshop',
      status: 'in_development',
      address: 'м. Київ, вул. Промислова, буд. 14, корп. В',
      description: 'Нова складальна дільниця на етапі монтажу стелажів, розведення живлення та тестового запуску обладнання. Відкриття заплановано на наступний місяць.',
      managerId: 'emp-12',
      allowedActionIds: 'act-setup,act-maint,act-assembly',
      ...makeBase(),
    },
    {
      id: 'loc-3',
      code: 'LOC-W1',
      name: 'Склад «Північ»',
      type: 'warehouse',
      status: 'active',
      address: 'м. Бровари, Логістичний парк «Північ», секція 7',
      description: 'Центральний розподільчий склад сировини та готової продукції. 4 вантажні доки, облік за ТЗД.',
      managerId: 'emp-03',
      allowedActionIds: 'act-loading,act-inventory,act-pack,act-qa',
      ...makeBase(),
    },
    {
      id: 'loc-4',
      code: 'LOC-F1',
      name: 'Виїзна група Центр',
      type: 'field',
      status: 'active',
      address: 'Київська, Житомирська та Чернігівська області',
      description: "Мобільні сервісні бригади для пусконалагоджувальних робіт, гарантійного ремонту та обстеження об'єктів замовників.",
      managerId: 'emp-10',
      allowedActionIds: 'act-client,act-maint,act-qa',
      ...makeBase(),
    },
    {
      id: 'loc-5',
      code: 'LOC-O1',
      name: 'Центральний офіс',
      type: 'office',
      status: 'active',
      address: 'м. Київ, просп. Науки, буд. 42, офіс 508',
      description: 'Операційне управління, HR, планування ресурсів, інженерія та контроль якості документації.',
      managerId: 'emp-01',
      allowedActionIds: 'act-duty,act-qa,act-inventory',
      ...makeBase(),
    },
    {
      id: 'loc-6',
      code: 'LOC-R1',
      name: 'Дистанційний диспетчерський центр',
      type: 'remote',
      status: 'in_development',
      address: 'Розподілена команда (дистанційно)',
      description: 'Пілотний запуск дистанційної диспетчеризації заявок і моніторингу складських залишків.',
      managerId: 'emp-14',
      allowedActionIds: 'act-duty,act-inventory',
      ...makeBase(),
    },
    {
      id: 'loc-7',
      code: 'LOC-OLD',
      name: 'Тимчасовий склад «Південь»',
      type: 'warehouse',
      status: 'inactive',
      address: 'м. Біла Церква, вул. Заводська, буд. 3',
      description: 'Архівний майданчик, закритий після переїзду залишків на склад «Північ». Збережений для історії відміток.',
      managerId: 'emp-03',
      allowedActionIds: 'act-loading,act-inventory',
      ...makeBase(),
    },
  ];

  const locationAssignments: LocationAssignment[] = [
    { id: 'la-1', locationId: 'loc-1', employeeId: 'emp-02', roleOrAction: 'Керівництво цехом', startDate: addDaysIso(today, -60), endDate: '', status: 'active', note: 'Постійне закріплення', ...makeBase() },
    { id: 'la-2', locationId: 'loc-1', employeeId: 'emp-05', roleOrAction: 'Збирання вузлів', startDate: addDaysIso(today, -30), endDate: addDaysIso(today, 30), status: 'active', note: 'Основна партія К-400', ...makeBase() },
    { id: 'la-3', locationId: 'loc-1', employeeId: 'emp-07', roleOrAction: 'Збирання вузлів', startDate: addDaysIso(today, -14), endDate: addDaysIso(today, 14), status: 'active', note: '', ...makeBase() },
    { id: 'la-4', locationId: 'loc-1', employeeId: 'emp-13', roleOrAction: 'Збирання вузлів', startDate: addDaysIso(today, -7), endDate: addDaysIso(today, 21), status: 'active', note: '', ...makeBase() },
    { id: 'la-5', locationId: 'loc-1', employeeId: 'emp-17', roleOrAction: 'Збирання вузлів (стажер)', startDate: addDaysIso(today, -5), endDate: addDaysIso(today, 25), status: 'active', note: 'Наставник — Новіков С.А.', ...makeBase() },
    { id: 'la-6', locationId: 'loc-1', employeeId: 'emp-06', roleOrAction: 'Контроль якості', startDate: addDaysIso(today, -20), endDate: '', status: 'active', note: '', ...makeBase() },
    { id: 'la-7', locationId: 'loc-2', employeeId: 'emp-12', roleOrAction: 'Налаштування дільниці', startDate: addDaysIso(today, -10), endDate: addDaysIso(today, 20), status: 'active', note: 'Монтаж електрощита', ...makeBase() },
    { id: 'la-8', locationId: 'loc-2', employeeId: 'emp-18', roleOrAction: 'Обслуговування обладнання', startDate: addDaysIso(today, 2), endDate: addDaysIso(today, 18), status: 'planned', note: 'Підключення лінії Б', ...makeBase() },
    { id: 'la-9', locationId: 'loc-3', employeeId: 'emp-03', roleOrAction: 'Управління складом', startDate: addDaysIso(today, -90), endDate: '', status: 'active', note: '', ...makeBase() },
    { id: 'la-10', locationId: 'loc-3', employeeId: 'emp-08', roleOrAction: 'Завантаження і розвантаження', startDate: addDaysIso(today, -30), endDate: addDaysIso(today, 60), status: 'active', note: '', ...makeBase() },
    { id: 'la-11', locationId: 'loc-3', employeeId: 'emp-09', roleOrAction: 'Пакування і маркування', startDate: addDaysIso(today, -15), endDate: addDaysIso(today, 15), status: 'active', note: '', ...makeBase() },
    { id: 'la-12', locationId: 'loc-3', employeeId: 'emp-16', roleOrAction: 'Завантаження і розвантаження', startDate: addDaysIso(today, -12), endDate: addDaysIso(today, 30), status: 'active', note: '', ...makeBase() },
    { id: 'la-13', locationId: 'loc-4', employeeId: 'emp-10', roleOrAction: 'Виїзд до клієнта', startDate: addDaysIso(today, -3), endDate: addDaysIso(today, 5), status: 'active', note: "Об'єкт «Технопарк Житомир»", ...makeBase() },
    { id: 'la-14', locationId: 'loc-4', employeeId: 'emp-15', roleOrAction: 'Виїзд до клієнта', startDate: addDaysIso(today, -2), endDate: addDaysIso(today, 4), status: 'active', note: 'ПНР вентиляції', ...makeBase() },
    { id: 'la-15', locationId: 'loc-5', employeeId: 'emp-01', roleOrAction: 'Чергування / управління', startDate: addDaysIso(today, -120), endDate: '', status: 'active', note: '', ...makeBase() },
    { id: 'la-16', locationId: 'loc-5', employeeId: 'emp-04', roleOrAction: 'HR та допуски', startDate: addDaysIso(today, -120), endDate: '', status: 'active', note: '', ...makeBase() },
    { id: 'la-17', locationId: 'loc-6', employeeId: 'emp-14', roleOrAction: 'Диспетчеризація (пілот)', startDate: addDaysIso(today, -5), endDate: addDaysIso(today, 30), status: 'active', note: '', ...makeBase() },
    { id: 'la-18', locationId: 'loc-7', employeeId: 'emp-08', roleOrAction: 'Інвентаризація', startDate: addDaysIso(today, -90), endDate: addDaysIso(today, -35), status: 'completed', note: 'Переїзд завершено', ...makeBase() },
  ];

  const dailyLogs: DailyLog[] = [
    { id: 'dl-1', date: today, employeeId: 'emp-05', locationId: 'loc-1', actionId: 'act-assembly', startTime: '08:00', endTime: '12:30', hours: 4.5, status: 'completed', comment: 'Зібрано 6 модулів серії К-400', ...makeBase() },
    { id: 'dl-2', date: today, employeeId: 'emp-05', locationId: 'loc-1', actionId: 'act-qa', startTime: '13:30', endTime: '17:00', hours: 3.5, status: 'in_progress', comment: 'Передача партії до ВТК', ...makeBase() },
    { id: 'dl-3', date: today, employeeId: 'emp-07', locationId: 'loc-1', actionId: 'act-assembly', startTime: '08:00', endTime: '16:30', hours: 8.5, status: 'in_progress', comment: 'Монтаж клемних рейок', ...makeBase() },
    { id: 'dl-4', date: today, employeeId: 'emp-06', locationId: 'loc-1', actionId: 'act-qa', startTime: '09:00', endTime: '17:00', hours: 8, status: 'in_progress', comment: 'Перевірка партії №142', ...makeBase() },
    { id: 'dl-5', date: today, employeeId: 'emp-08', locationId: 'loc-3', actionId: 'act-loading', startTime: '08:00', endTime: '16:00', hours: 8, status: 'in_progress', comment: 'Розвантаження 2 фур комплектуючих', ...makeBase() },
    { id: 'dl-6', date: today, employeeId: 'emp-09', locationId: 'loc-3', actionId: 'act-pack', startTime: '08:30', endTime: '16:30', hours: 8, status: 'completed', comment: 'Маркування замовлення #891', ...makeBase() },
    { id: 'dl-7', date: today, employeeId: 'emp-10', locationId: 'loc-4', actionId: 'act-client', startTime: '09:00', endTime: '18:00', hours: 9, status: 'in_progress', comment: "Налагодження щита на об'єкті замовника", ...makeBase() },
    { id: 'dl-8', date: today, employeeId: 'emp-12', locationId: 'loc-2', actionId: 'act-setup', startTime: '08:30', endTime: '17:00', hours: 8.5, status: 'in_progress', comment: 'Розмітка кабельних трас', ...makeBase() },
    { id: 'dl-9', date: today, employeeId: 'emp-16', locationId: 'loc-3', actionId: 'act-loading', startTime: '08:00', endTime: '16:00', hours: 8, status: 'in_progress', comment: 'Розміщення палет у зоні С', ...makeBase() },
    { id: 'dl-10', date: addDaysIso(today, -1), employeeId: 'emp-05', locationId: 'loc-1', actionId: 'act-assembly', startTime: '08:00', endTime: '17:00', hours: 9, status: 'completed', comment: 'Завершення збирання партії №141', ...makeBase() },
    { id: 'dl-11', date: addDaysIso(today, -1), employeeId: 'emp-11', locationId: 'loc-3', actionId: 'act-inventory', startTime: '09:00', endTime: '17:00', hours: 8, status: 'completed', comment: 'Вибіркова ревізія кріплень', ...makeBase() },
    { id: 'dl-12', date: addDaysIso(today, -2), employeeId: 'emp-18', locationId: 'loc-1', actionId: 'act-maint', startTime: '08:00', endTime: '16:00', hours: 8, status: 'completed', comment: 'Заміна датчиків на стенді №2', ...makeBase() },
    { id: 'dl-13', date: addDaysIso(today, -3), employeeId: 'emp-21', locationId: 'loc-3', actionId: 'act-pack', startTime: '09:00', endTime: '18:00', hours: 9, status: 'completed', comment: 'Підготовка відвантаження регіонам', ...makeBase() },
    { id: 'dl-14', date: addDaysIso(today, -4), employeeId: 'emp-23', locationId: 'loc-1', actionId: 'act-assembly', startTime: '09:00', endTime: '15:00', hours: 6, status: 'completed', comment: 'Навчальна зміна', ...makeBase() },
    { id: 'dl-15', date: addDaysIso(today, -2), employeeId: 'emp-15', locationId: 'loc-4', actionId: 'act-client', startTime: '08:00', endTime: '18:00', hours: 10, status: 'completed', comment: 'Діагностика контролера в Чернігові', ...makeBase() },
  ];

  // Note: Notice employees intentionally unassigned today:
  // emp-11 (Васильєва), emp-18 (Філіппов — planned in 2 days), emp-21 (Тарасова), emp-23 (Ковальов), emp-24 (Нікітіна)
  // Plus unavailable: emp-19 (vacation), emp-20 (sick), emp-22 (business_trip)

  const shifts: Shift[] = [];
  let sIdx = 1;
  for (let d = -3; d <= 3; d++) {
    const dt = addDaysIso(today, d);
    employees.slice(0, 14).forEach((emp, i) => {
      let shiftType: Shift['shiftType'] = 'day';
      let planned = 8;
      let actual = d <= 0 ? 8 : 0;
      let status: Shift['status'] = d < 0 ? 'completed' : d === 0 ? 'confirmed' : 'planned';

      if (emp.id === 'emp-14') shiftType = 'remote';
      if (i % 6 === 2 && d === -1) actual = 10; // overtime
      if (emp.id === 'emp-13' && d === 2) {
        shiftType = 'night';
        planned = 8;
      }
      shifts.push({
        id: `sh-${sIdx++}`,
        employeeId: emp.id,
        date: dt,
        shiftType,
        plannedHours: planned,
        actualHours: actual,
        status,
        note: actual > planned ? 'Понаднормові за терміновим замовленням' : '',
        ...makeBase(),
      });
    });
  }
  // Explicit absence shifts
  shifts.push(
    { id: `sh-${sIdx++}`, employeeId: 'emp-19', date: today, shiftType: 'vacation', plannedHours: 0, actualHours: 0, status: 'confirmed', note: 'Відпустка до наступного тижня', ...makeBase() },
    { id: `sh-${sIdx++}`, employeeId: 'emp-20', date: today, shiftType: 'sick', plannedHours: 0, actualHours: 0, status: 'confirmed', note: 'Лікарняний лист', ...makeBase() },
    { id: `sh-${sIdx++}`, employeeId: 'emp-22', date: today, shiftType: 'business_trip', plannedHours: 8, actualHours: 8, status: 'confirmed', note: 'Виїзд до Львова', ...makeBase() }
  );

  const assets: Asset[] = [
    { id: 'ast-1', employeeId: 'emp-01', assetName: 'MacBook Pro 14 M3', category: 'Ноутбуки та планшети', serialNumber: 'SN-MBP-8841', assignedAt: '2024-02-10', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-2', employeeId: 'emp-02', assetName: 'Планшет захищений Galaxy Tab Active', category: 'Ноутбуки та планшети', serialNumber: 'SN-GTA-2093', assignedAt: '2024-04-12', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-3', employeeId: 'emp-05', assetName: 'Шуруповерт Bosch GSR 18V', category: 'Електроінструмент', serialNumber: 'BSH-18V-4410', assignedAt: '2024-05-01', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-4', employeeId: 'emp-06', assetName: 'Мультиметр Fluke 179', category: 'Електроінструмент', serialNumber: 'FLK-179-1129', assignedAt: '2023-11-18', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-5', employeeId: 'emp-08', assetName: 'ТЗД Zebra TC26', category: 'Ноутбуки та планшети', serialNumber: 'ZBR-TC26-7731', assignedAt: '2024-01-20', returnedAt: '', condition: 'fair', status: 'assigned', ...makeBase() },
    { id: 'ast-6', employeeId: 'emp-10', assetName: 'Перфоратор Makita HR2470', category: 'Електроінструмент', serialNumber: 'MKT-2470-3302', assignedAt: '2024-06-05', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-7', employeeId: 'emp-12', assetName: 'Тепловізор Testo 872', category: 'Електроінструмент', serialNumber: 'TST-872-0041', assignedAt: '2024-08-14', returnedAt: '', condition: 'new', status: 'assigned', ...makeBase() },
    { id: 'ast-8', employeeId: 'emp-16', assetName: 'Комплект ЗІЗ (зима, розмір 50)', category: 'ЗІЗ та спецодяг', serialNumber: 'PPE-W-5016', assignedAt: '2024-10-01', returnedAt: '', condition: 'new', status: 'assigned', ...makeBase() },
    { id: 'ast-9', employeeId: 'emp-03', assetName: 'Майстер-ключ Склад «Північ»', category: 'Перепустки та ключі', serialNumber: 'KEY-N-001', assignedAt: '2022-01-15', returnedAt: '', condition: 'good', status: 'assigned', ...makeBase() },
    { id: 'ast-10', employeeId: 'emp-18', assetName: 'Комплект діелектричного інструменту', category: 'Електроінструмент', serialNumber: 'DIEL-18-994', assignedAt: '2024-07-10', returnedAt: '', condition: 'good', status: 'maintenance', ...makeBase() },
    { id: 'ast-11', employeeId: 'emp-09', assetName: 'Рація Motorola XT420', category: 'Електроінструмент', serialNumber: 'MTR-420-512', assignedAt: '2023-09-01', returnedAt: '2024-09-15', condition: 'good', status: 'returned', ...makeBase() },
    { id: 'ast-12', employeeId: 'emp-22', assetName: 'Страхувальна привʼязь 3M Protecta', category: 'ЗІЗ та спецодяг', serialNumber: '3MP-9012', assignedAt: '2024-09-03', returnedAt: '', condition: 'new', status: 'assigned', ...makeBase() },
  ];

  const vacations: Vacation[] = [
    // Поточні відпустки (активні сьогодні)
    { id: 'vac-1', employeeId: 'emp-19', vacationType: 'annual', startDate: addDaysIso(today, -5), endDate: addDaysIso(today, 9), daysCount: 15, status: 'active', note: 'Щорічна оплачувана відпустка', ...makeBase() },
    { id: 'vac-2', employeeId: 'emp-08', vacationType: 'annual', startDate: addDaysIso(today, -2), endDate: addDaysIso(today, 5), daysCount: 8, status: 'active', note: 'Запланована частина відпустки', ...makeBase() },
    { id: 'vac-3', employeeId: 'emp-15', vacationType: 'study', startDate: addDaysIso(today, -3), endDate: addDaysIso(today, 4), daysCount: 8, status: 'active', note: 'Екзаменаційна сесія', ...makeBase() },
    // Майбутні відпустки
    { id: 'vac-4', employeeId: 'emp-05', vacationType: 'annual', startDate: addDaysIso(today, 4), endDate: addDaysIso(today, 17), daysCount: 14, status: 'approved', note: 'Основна частина відпустки, заміна — Новіков/Федоров', ...makeBase() },
    { id: 'vac-5', employeeId: 'emp-06', vacationType: 'annual', startDate: addDaysIso(today, 10), endDate: addDaysIso(today, 23), daysCount: 14, status: 'approved', note: 'Графік Q1', ...makeBase() },
    { id: 'vac-6', employeeId: 'emp-02', vacationType: 'additional', startDate: addDaysIso(today, 14), endDate: addDaysIso(today, 18), daysCount: 5, status: 'planned', note: 'За ненормований робочий день', ...makeBase() },
    { id: 'vac-7', employeeId: 'emp-10', vacationType: 'annual', startDate: addDaysIso(today, 22), endDate: addDaysIso(today, 35), daysCount: 14, status: 'approved', note: "Поїздка з сім'єю", ...makeBase() },
    { id: 'vac-8', employeeId: 'emp-14', vacationType: 'unpaid', startDate: addDaysIso(today, 28), endDate: addDaysIso(today, 32), daysCount: 5, status: 'planned', note: 'За сімейними обставинами', ...makeBase() },
    { id: 'vac-9', employeeId: 'emp-03', vacationType: 'annual', startDate: addDaysIso(today, 40), endDate: addDaysIso(today, 53), daysCount: 14, status: 'planned', note: 'Весняна відпустка', ...makeBase() },
    // Завершені відпустки
    { id: 'vac-10', employeeId: 'emp-12', vacationType: 'annual', startDate: addDaysIso(today, -24), endDate: addDaysIso(today, -11), daysCount: 14, status: 'completed', note: 'Перша половина щорічної відпустки', ...makeBase() },
    { id: 'vac-11', employeeId: 'emp-09', vacationType: 'unpaid', startDate: addDaysIso(today, -15), endDate: addDaysIso(today, -12), daysCount: 4, status: 'completed', note: 'Відпрацьовано за погодженням', ...makeBase() },
    { id: 'vac-12', employeeId: 'emp-21', vacationType: 'annual', startDate: addDaysIso(today, -40), endDate: addDaysIso(today, -27), daysCount: 14, status: 'completed', note: '', ...makeBase() },
  ];

  const usersRoles: UserRole[] = [
    { id: 'ur-1', employeeId: 'emp-01', email: 'admin@staffsystem.local', systemRole: 'admin', allowedModules: '*', allowedLocationIds: '*', isActive: true, ...makeBase() },
    { id: 'ur-2', employeeId: 'emp-02', email: 'e.morozova@staffsystem.local', systemRole: 'manager', allowedModules: '*', allowedLocationIds: 'loc-1,loc-2,loc-5', isActive: true, ...makeBase() },
    { id: 'ur-3', employeeId: 'emp-03', email: 'd.volkov@staffsystem.local', systemRole: 'manager', allowedModules: '*', allowedLocationIds: 'loc-3,loc-6', isActive: true, ...makeBase() },
    { id: 'ur-4', employeeId: 'emp-04', email: 'a.lebedeva@staffsystem.local', systemRole: 'hr', allowedModules: '*', allowedLocationIds: '*', isActive: true, ...makeBase() },
    { id: 'ur-5', employeeId: 'emp-05', email: 's.novikov@staffsystem.local', systemRole: 'employee', allowedModules: 'Dashboard,DailyLogs,Shifts,Assets,Vacations', allowedLocationIds: 'loc-1,loc-2', isActive: true, ...makeBase() },
    { id: 'ur-6', employeeId: 'emp-24', email: 'p.nikitina@staffsystem.local', systemRole: 'viewer', allowedModules: '*', allowedLocationIds: '*', isActive: true, ...makeBase() },
  ];

  const auditLog: AuditLogEntry[] = [
    {
      id: 'aud-seed-1',
      timestamp: nowIso(),
      actorEmail: 'admin@staffsystem.local',
      entityType: 'Locations',
      entityId: 'loc-2',
      action: 'update',
      beforeJson: JSON.stringify({ status: 'inactive' }),
      afterJson: JSON.stringify({ status: 'in_development', name: 'Дільниця «Схід» (Лінія Б)' }),
    },
    {
      id: 'aud-seed-2',
      timestamp: nowIso(),
      actorEmail: 'e.morozova@staffsystem.local',
      entityType: 'DailyLogs',
      entityId: 'dl-1',
      action: 'create',
      beforeJson: '',
      afterJson: JSON.stringify({ employeeId: 'emp-05', locationId: 'loc-1', actionId: 'act-assembly', hours: 4.5 }),
    },
    {
      id: 'aud-seed-3',
      timestamp: nowIso(),
      actorEmail: 'a.lebedeva@staffsystem.local',
      entityType: 'Vacations',
      entityId: 'vac-4',
      action: 'update',
      beforeJson: JSON.stringify({ status: 'planned' }),
      afterJson: JSON.stringify({ status: 'approved', startDate: addDaysIso(today, 4), endDate: addDaysIso(today, 17) }),
    },
  ];

  return {
    Employees: employees,
    Shifts: shifts,
    Assets: assets,
    Vacations: vacations,
    Dictionaries: dictionaries,
    AuditLog: auditLog,
    UsersRoles: usersRoles,
    Locations: locations,
    Actions: actions,
    DailyLogs: dailyLogs,
    RolePermissions: buildRolePermissions(),
    LocationAssignments: locationAssignments,
  };
}
