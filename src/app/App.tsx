import { useEffect, useState } from "react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  Package, Truck, ChefHat, DollarSign, Bell, LogOut,
  CheckCircle, AlertCircle, X, ChevronRight, BarChart2,
  FileText, Clock, CreditCard, User, Eye, EyeOff,
  FileSpreadsheet, Receipt, CalendarDays, MapPin,
  CalendarClock, UserPlus, Pencil, Trash2, Save, ShieldCheck,
  Route, WalletCards, Plus, ClipboardList, Utensils, Maximize2, Minimize2,
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────
type Role = "admin" | "trabajador" | "gestor_pedidos" | "comedor" | "contable";
type WorkerRole = Exclude<Role, "admin">;
type PermissionKey = "dashboard" | "pedidos" | "restaurante" | "asignar_recorrido" | "mi_ruta" | "comedor" | "contable" | "nominas" | "caja_chica" | "notifications" | "workers";

interface UserAccount {
  id: string;
  name: string;
  username: string;
  password: string;
  role: Role;
  route?: string;
  phone?: string;
  email?: string;
  documentId?: string;
  permissions: PermissionKey[];
}

interface FoodItem {
  name: string;
  quantity: number;
  price: number;
  category?: string;
  dishId?: string;
}

interface RestaurantDish {
  id: string;
  name: string;
  category: string;
  price: number;
}

interface PaymentEntry {
  id: string;
  amount: number;
  workerId: string;
  workerName: string;
  timestamp: string;
  type: "abono" | "pago_completo";
}

interface Order {
  id: string;
  clientName: string;
  clientAddress: string;
  clientPhone: string;
  items: FoodItem[];
  observations: string;
  route: string;
  assignedTo: string;
  deliveryStatus: "pending" | "delivered";
  paymentStatus: "paid" | "partial" | "unpaid";
  totalAmount: number;
  amountPaid: number;
  isDebtor: boolean;
  paymentCommitment: string;
  paymentHistory: PaymentEntry[];
  createdAt: string;
}

interface AccountingMessage {
  id: string;
  orderId: string;
  clientName: string;
  clientAddress: string;
  route: string;
  sentBy: string;
  sentById: string;
  message: string;
  timestamp: string;
  read: boolean;
}

interface Notification {
  id: string;
  type: "abono" | "payment" | "observation" | "order_change" | "route_assignment" | "petty_cash";
  workerId: string;
  workerName: string;
  workerRole: Role;
  description: string;
  timestamp: string;
  read: boolean;
  orderId: string;
}

interface PettyCashLoan {
  id: string;
  workerId: string;
  workerName: string;
  amount: number;
  amountPaid: number;
  reason: string;
  createdAt: string;
  payments: PaymentEntry[];
}

const API_BASE = "http://127.0.0.1:8000/core/api";

async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options,
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}

const apiGetProducts = () => apiJson<{ products: RestaurantDish[] }>("/products/");
const apiSaveProduct = (dish: RestaurantDish) =>
  apiJson<RestaurantDish>("/products/save/", { method: "POST", body: JSON.stringify(dish) });
const apiDeleteProduct = (dishId: string) =>
  apiJson<{ deleted: string }>(`/products/${encodeURIComponent(dishId)}/delete/`, { method: "DELETE" });
const apiGetOrders = () => apiJson<{ orders: Order[] }>("/orders/");
const apiSaveOrder = (order: Order) =>
  apiJson<Order>("/orders/save/", { method: "POST", body: JSON.stringify(order) });
const apiDeleteOrder = (orderId: string) =>
  apiJson<{ deleted: string }>(`/orders/${encodeURIComponent(orderId)}/delete/`, { method: "DELETE" });
const apiAssignRoute = (workerId: string, route: string, orderIds: string[]) =>
  apiJson<{ orders: Order[] }>("/assign-route/", { method: "POST", body: JSON.stringify({ workerId, route, orderIds }) });
const apiRegisterPayment = (orderId: string, amount: number) =>
  apiJson<Order>(`/orders/${encodeURIComponent(orderId)}/payments/`, { method: "POST", body: JSON.stringify({ amount }) });
const apiGetWorkers = () => apiJson<{ workers: UserAccount[] }>("/workers/");
const apiSaveWorker = (worker: UserAccount) =>
  apiJson<UserAccount>("/workers/save/", { method: "POST", body: JSON.stringify(worker) });
const apiDeleteWorker = (workerId: string) =>
  apiJson<{ deleted: string }>(`/workers/${encodeURIComponent(workerId)}/delete/`, { method: "DELETE" });
const apiGetPettyCash = () => apiJson<{ loans: PettyCashLoan[] }>("/petty-cash/");
const apiSavePettyCash = (loan: PettyCashLoan) =>
  apiJson<PettyCashLoan>("/petty-cash/save/", { method: "POST", body: JSON.stringify(loan) });
const apiPayPettyCash = (loanId: string, amount: number, user: UserAccount) =>
  apiJson<PettyCashLoan>(`/petty-cash/${encodeURIComponent(loanId)}/payments/`, {
    method: "POST",
    body: JSON.stringify({ amount, workerId: user.id, workerName: user.name }),
  });
const apiGetPayrolls = () => apiJson<{ payrolls: Array<{ id: number; date: string }> }>("/payroll/");
const apiDeletePayroll = (payrollId: number) =>
  apiJson<{ deleted: number; date: string }>(`/payroll/${payrollId}/delete/`, { method: "DELETE" });

// ── Static Data ────────────────────────────────────────────────
function defaultPermissionsForRole(role: Role): PermissionKey[] {
  const defaults: Record<Role, PermissionKey[]> = {
    admin: ["dashboard", "pedidos", "restaurante", "asignar_recorrido", "mi_ruta", "comedor", "contable", "nominas", "caja_chica", "notifications", "workers"],
    trabajador: ["dashboard", "mi_ruta", "caja_chica"],
    gestor_pedidos: ["dashboard", "pedidos", "restaurante", "asignar_recorrido"],
    comedor: ["dashboard", "comedor", "restaurante"],
    contable: ["dashboard", "contable", "nominas", "asignar_recorrido", "caja_chica"],
  };
  return defaults[role];
}

const USERS: UserAccount[] = [
  { id: "u1", name: "Carlos Jiménez", username: "admin", password: "admin123", role: "admin", email: "admin@deliveryjose.local", permissions: defaultPermissionsForRole("admin") },
  { id: "u2", name: "María García", username: "gestor1", password: "gestor123", role: "gestor_pedidos", email: "gestor@deliveryjose.local", permissions: defaultPermissionsForRole("gestor_pedidos") },
  { id: "u3", name: "Juan Pérez", username: "trab1", password: "trab123", role: "trabajador", route: "Recorrido 1", phone: "8888-0101", permissions: defaultPermissionsForRole("trabajador") },
  { id: "u4", name: "Ana López", username: "trab2", password: "trab456", role: "trabajador", route: "Recorrido 2", phone: "8888-0202", permissions: defaultPermissionsForRole("trabajador") },
  { id: "u5", name: "Luis Comedor", username: "comedor1", password: "com123", role: "comedor", permissions: defaultPermissionsForRole("comedor") },
  { id: "u6", name: "Rosa Vargas", username: "conta1", password: "con123", role: "contable", permissions: defaultPermissionsForRole("contable") },
  { id: "u7", name: "Pedro Castillo", username: "trab3", password: "trab789", role: "trabajador", route: "Recorrido 3", phone: "8888-0303", permissions: defaultPermissionsForRole("trabajador") },
  { id: "u8", name: "Lucía Torres", username: "trab4", password: "trab987", role: "trabajador", route: "Recorrido 4", phone: "8888-0404", permissions: defaultPermissionsForRole("trabajador") },
];

const ROUTE_OPTIONS = ["Recorrido 1", "Recorrido 2", "Recorrido 3", "Recorrido 4"];

const INITIAL_DISHES: RestaurantDish[] = [
  { id: "d1", name: "Arroz con Pollo", category: "Almuerzo", price: 3500 },
  { id: "d2", name: "Ensalada Cesar", category: "Plato a la carta", price: 1200 },
  { id: "d3", name: "Bandeja Paisa", category: "Almuerzo", price: 4500 },
  { id: "d4", name: "Sopa del Dia", category: "Entrada", price: 2800 },
  { id: "d5", name: "Jugo Natural", category: "Bebida", price: 800 },
  { id: "d6", name: "Postre del Dia", category: "Postre", price: 1500 },
];

const INITIAL_ORDERS: Order[] = [
  {
    id: "P001",
    clientName: "Roberto Méndez",
    clientAddress: "Av. Principal 123",
    items: [
      { name: "Arroz con Pollo", quantity: 2, price: 3500 },
      { name: "Ensalada César", quantity: 1, price: 1200 },
    ],
    observations: "Sin picante, entregar antes de las 12:30",
    route: "Recorrido 1",
    assignedTo: "u3",
    paymentStatus: "unpaid",
    totalAmount: 8200,
    amountPaid: 0,
    isDebtor: false,
    paymentHistory: [],
    createdAt: "2026-06-05 08:00",
  },
  {
    id: "P002",
    clientName: "Diana Castro",
    clientAddress: "Calle 5 #45",
    items: [
      { name: "Bandeja Paisa", quantity: 1, price: 4500 },
      { name: "Jugo Natural", quantity: 2, price: 800 },
    ],
    observations: "",
    route: "Recorrido 1",
    assignedTo: "u3",
    paymentStatus: "paid",
    totalAmount: 6100,
    amountPaid: 6100,
    isDebtor: false,
    paymentHistory: [
      {
        id: "ph1",
        amount: 6100,
        workerId: "u3",
        workerName: "Juan Pérez",
        timestamp: "2026-06-05 11:45",
        type: "pago_completo",
      },
    ],
    createdAt: "2026-06-05 08:15",
  },
  {
    id: "P003",
    clientName: "Marcos Ruiz",
    clientAddress: "Barrio Centro #78",
    items: [
      { name: "Ensalada César", quantity: 2, price: 1200 },
      { name: "Sopa del Día", quantity: 1, price: 2800 },
    ],
    observations: "Dejar en portería",
    route: "Recorrido 2",
    assignedTo: "u4",
    paymentStatus: "partial",
    totalAmount: 5200,
    amountPaid: 2000,
    isDebtor: true,
    paymentHistory: [
      {
        id: "ph2",
        amount: 2000,
        workerId: "u4",
        workerName: "Ana López",
        timestamp: "2026-06-05 12:10",
        type: "abono",
      },
    ],
    createdAt: "2026-06-05 08:30",
  },
  {
    id: "P004",
    clientName: "Patricia Vega",
    clientAddress: "Calle Sur 22",
    items: [
      { name: "Arroz con Pollo", quantity: 1, price: 3500 },
      { name: "Ensalada César", quantity: 1, price: 1200 },
      { name: "Postre del Día", quantity: 1, price: 1500 },
    ],
    observations: "Alérgica al maní — sin maní en todo el pedido",
    route: "Recorrido 2",
    assignedTo: "u4",
    paymentStatus: "unpaid",
    totalAmount: 6200,
    amountPaid: 0,
    isDebtor: false,
    paymentHistory: [],
    createdAt: "2026-06-05 08:45",
  },
  {
    id: "P005",
    clientName: "Santiago Mora",
    clientAddress: "Av. Norte 55",
    items: [
      { name: "Bandeja Paisa", quantity: 2, price: 4500 },
      { name: "Sopa del Día", quantity: 2, price: 2800 },
      { name: "Jugo Natural", quantity: 2, price: 800 },
    ],
    observations: "",
    route: "Recorrido 1",
    assignedTo: "u3",
    paymentStatus: "unpaid",
    totalAmount: 16200,
    amountPaid: 0,
    isDebtor: false,
    paymentHistory: [],
    createdAt: "2026-06-05 09:00",
  },
  {
    id: "P006",
    clientName: "Carmen Solano",
    clientAddress: "Residencial Las Palmas 8",
    items: [
      { name: "Postre del Día", quantity: 3, price: 1500 },
      { name: "Jugo Natural", quantity: 3, price: 800 },
    ],
    observations: "",
    route: "Recorrido 2",
    assignedTo: "u4",
    paymentStatus: "unpaid",
    totalAmount: 6900,
    amountPaid: 0,
    isDebtor: false,
    paymentHistory: [],
    createdAt: "2026-06-05 09:15",
  },
  {
    id: "P007",
    clientName: "Marta Núñez",
    clientAddress: "Av. Siempre Viva 45",
    items: [
      { name: "Sopa del Día", quantity: 2, price: 2800 },
      { name: "Jugo Natural", quantity: 2, price: 800 },
    ],
    observations: "Sin cubiertos, entregar en recepción",
    route: "Recorrido 1",
    assignedTo: "u3",
    paymentStatus: "paid",
    totalAmount: 7200,
    amountPaid: 7200,
    isDebtor: false,
    paymentHistory: [
      {
        id: "ph3",
        amount: 7200,
        workerId: "u3",
        workerName: "Juan Pérez",
        timestamp: "2026-06-04 14:00",
        type: "pago_completo",
      },
    ],
    createdAt: "2026-06-04 10:00",
  },
  {
    id: "P008",
    clientName: "José Salas",
    clientAddress: "Calle Luna 18",
    items: [
      { name: "Bandeja Paisa", quantity: 1, price: 4500 },
      { name: "Postre del Día", quantity: 1, price: 1500 },
    ],
    observations: "Llamar al celular al llegar",
    route: "Recorrido 2",
    assignedTo: "u4",
    paymentStatus: "partial",
    totalAmount: 6000,
    amountPaid: 2500,
    isDebtor: true,
    paymentHistory: [
      {
        id: "ph4",
        amount: 2500,
        workerId: "u4",
        workerName: "Ana López",
        timestamp: "2026-06-04 12:20",
        type: "abono",
      },
    ],
    createdAt: "2026-06-04 11:30",
  },
  {
    id: "P009",
    clientName: "Ana María",
    clientAddress: "Barrio San José 12",
    items: [
      { name: "Arroz con Pollo", quantity: 1, price: 3500 },
      { name: "Ensalada César", quantity: 1, price: 1200 },
    ],
    observations: "Sin cebolla",
    route: "Recorrido 1",
    assignedTo: "u3",
    paymentStatus: "unpaid",
    totalAmount: 4700,
    amountPaid: 0,
    isDebtor: false,
    paymentHistory: [],
    createdAt: "2026-06-03 09:20",
  },
];

const INITIAL_NOTIFICATIONS: Notification[] = [
  {
    id: "n1",
    type: "abono",
    workerId: "u4",
    workerName: "Ana López",
    workerRole: "trabajador",
    description: "Registró abono de ₡2.000 para Marcos Ruiz — Pedido #P003",
    timestamp: "2026-06-05 12:10",
    read: false,
    orderId: "P003",
  },
  {
    id: "n2",
    type: "payment",
    workerId: "u3",
    workerName: "Juan Pérez",
    workerRole: "trabajador",
    description: "Marcó pago completo de ₡6.100 para Diana Castro — Pedido #P002",
    timestamp: "2026-06-05 11:45",
    read: false,
    orderId: "P002",
  },
];

const INITIAL_PETTY_CASH: PettyCashLoan[] = [
  {
    id: "pc1",
    workerId: "u3",
    workerName: "Juan Pérez",
    amount: 12000,
    amountPaid: 4000,
    reason: "Cambio para entregas",
    createdAt: "2026-06-05 07:45",
    payments: [
      { id: "pcp1", amount: 4000, workerId: "u3", workerName: "Juan Pérez", timestamp: "2026-06-06 16:30", type: "abono" },
    ],
  },
];

// ── Helpers ────────────────────────────────────────────────────
const fmt = (n: number) => "₡" + n.toLocaleString("es-CR");

const roleLabel: Record<Role, string> = {
  admin: "Administrador",
  trabajador: "Trabajador",
  gestor_pedidos: "Gestión de Pedidos",
  comedor: "Comedor",
  contable: "Gestión Contable",
};

const roleColors: Record<Role, string> = {
  admin: "bg-purple-500/20 text-purple-300 border-purple-500/30",
  trabajador: "bg-orange-500/20 text-orange-300 border-orange-500/30",
  gestor_pedidos: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  comedor: "bg-green-500/20 text-green-300 border-green-500/30",
  contable: "bg-teal-500/20 text-teal-300 border-teal-500/30",
};

const permissionLabel: Record<PermissionKey, string> = {
  dashboard: "Resumen operativo",
  pedidos: "Gestion de pedidos",
  restaurante: "Restaurante",
  asignar_recorrido: "Asignar recorrido",
  mi_ruta: "Mi ruta y cobros",
  comedor: "Comedor y observaciones",
  contable: "Contabilidad",
  nominas: "Nominas",
  caja_chica: "Prestamos caja chica",
  notifications: "Bandeja de actividad",
  workers: "Perfiles trabajadores",
};

const workerPermissionOptions: PermissionKey[] = [
  "dashboard",
  "pedidos",
  "restaurante",
  "asignar_recorrido",
  "mi_ruta",
  "comedor",
  "contable",
  "nominas",
  "caja_chica",
  "notifications",
];

const hasPermission = (user: UserAccount, permission: PermissionKey) =>
  user.role === "admin" || user.permissions.includes(permission);

const timestamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const formatTimestamp = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

const orderDateKey = (createdAt: string) => createdAt.slice(0, 10);

const parseOrderDateTime = (createdAt: string) => {
  const normalized = createdAt.includes("T") ? createdAt : createdAt.replace(" ", "T");
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return new Date(`${orderDateKey(createdAt)}T23:59:59`);
};

const paymentStatusFromAmount = (amountPaid: number, totalAmount: number): Order["paymentStatus"] => {
  if (amountPaid >= totalAmount) return "paid";
  if (amountPaid > 0) return "partial";
  return "unpaid";
};

const balanceDue = (order: Order) => Math.max(order.totalAmount - order.amountPaid, 0);
const hasPendingBalance = (order: Order) => balanceDue(order) > 0;

const normalizeOrderPayment = (order: Order): Order => {
  const amountPaid = Math.min(Math.max(order.amountPaid, 0), order.totalAmount);
  return {
    ...order,
    amountPaid,
    paymentStatus: paymentStatusFromAmount(amountPaid, order.totalAmount),
    isDebtor: amountPaid < order.totalAmount,
  };
};

const syncOrderItemWithDish = (order: Order, dish: RestaurantDish): Order => {
  let changed = false;
  const items = order.items.map((item) => {
    if (item.dishId !== dish.id) return item;
    changed = true;
    return { ...item, name: dish.name, category: dish.category, price: dish.price };
  });
  if (!changed) return order;
  const totalAmount = items.reduce((sum, item) => sum + item.quantity * item.price, 0);
  return normalizeOrderPayment({ ...order, items, totalAmount });
};

const onlyDigits = (value: string) => value.replace(/\D/g, "");

const isValidEcuadorCedula = (value: string) => {
  const digits = onlyDigits(value);
  return /^\d{10}$/.test(digits);
};

const isValidPhone = (value: string) => {
  return /^\d{10}$/.test(onlyDigits(value));
};

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

const downloadTextFile = (filename: string, mime: string, content: string) => {
  const encodedContent = mime.includes("charset=utf-8") || mime.includes("json") || mime.includes("excel")
    ? `\ufeff${content}`
    : content;
  const blob = new Blob([encodedContent], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const escapeCell = (value: string | number) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const buildProductSummary = (orders: Order[]) =>
  Object.values(
    orders.reduce<Record<string, { name: string; quantity: number; revenue: number }>>((summary, order) => {
      order.items.forEach((item) => {
        if (!summary[item.name]) summary[item.name] = { name: item.name, quantity: 0, revenue: 0 };
        summary[item.name].quantity += item.quantity;
        summary[item.name].revenue += item.quantity * item.price;
      });
      return summary;
    }, {})
  ).sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue);

const buildDailyLedgers = (orders: Order[], now = new Date()) =>
  Object.entries(
    orders.reduce<Record<string, Order[]>>((groups, order) => {
      const key = orderDateKey(order.createdAt);
      groups[key] = [...(groups[key] ?? []), order];
      return groups;
    }, {})
  )
    .map(([date, dayOrders]) => {
      const projected = dayOrders.reduce((s, o) => s + o.totalAmount, 0);
      const collected = dayOrders.reduce((s, o) => s + o.amountPaid, 0);
      const latestOrderAt = dayOrders.reduce((latest, order) => {
        const createdAt = parseOrderDateTime(order.createdAt);
        return createdAt > latest ? createdAt : latest;
      }, parseOrderDateTime(dayOrders[0]?.createdAt ?? `${date} 00:00`));
      const automaticAt = new Date(latestOrderAt.getTime() + 24 * 60 * 60 * 1000);
      return {
        date,
        orders: dayOrders,
        projected,
        collected,
        pending: projected - collected,
        productsSold: buildProductSummary(dayOrders),
        grossProfit: projected,
        automaticAt: formatTimestamp(automaticAt),
        isAutomatic: now.getTime() >= automaticAt.getTime(),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

const serializePayrollArchive = (ledger: ReturnType<typeof buildDailyLedgers>[number]) => ({
  date: ledger.date,
  generatedAt: timestamp(),
  automaticAt: ledger.automaticAt,
  type: "automatic_24h",
  totals: {
    projected: ledger.projected,
    collected: ledger.collected,
    pending: ledger.pending,
    grossProfit: ledger.grossProfit,
  },
  productsSold: ledger.productsSold,
  orders: ledger.orders.map((order) => ({
    id: order.id,
    clientName: order.clientName,
    clientPhone: order.clientPhone,
    clientAddress: order.clientAddress,
    route: order.route,
    assignedTo: order.assignedTo,
    items: order.items,
    observations: order.observations,
    totalAmount: order.totalAmount,
    amountPaid: order.amountPaid,
    balanceDue: balanceDue(order),
    paymentStatus: order.paymentStatus,
    paymentHistory: order.paymentHistory,
    createdAt: order.createdAt,
  })),
});

const exportLedgerExcel = (ledger: ReturnType<typeof buildDailyLedgers>[number]) => {
  const rows = [
    ["Fecha", "Pedido", "Cliente", "Dirección", "Ruta", "Total", "Abonado", "Saldo", "Estado", "Observaciones"],
    ...ledger.orders.map((o) => [
      ledger.date,
      o.id,
      o.clientName,
      o.clientAddress,
      o.route,
      o.totalAmount,
      o.amountPaid,
      o.totalAmount - o.amountPaid,
      o.paymentStatus,
      o.observations,
    ]),
    ["", "", "", "", "Totales", ledger.projected, ledger.collected, ledger.pending, "", ""],
    [],
    ["Productos vendidos", "Cantidad", "Ganancia bruta", "", "", "", "", "", "", ""],
    ...ledger.productsSold.map((product) => [product.name, product.quantity, product.revenue, "", "", "", "", "", "", ""]),
  ];
  const table = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeCell(cell)}</td>`).join("")}</tr>`)
    .join("");
  downloadTextFile(
    `nomina-${ledger.date}.xls`,
    "application/vnd.ms-excel;charset=utf-8",
    `<html><head><meta charset="utf-8" /></head><body><table>${table}</table></body></html>`
  );
};

const exportLedgerJson = (ledger: ReturnType<typeof buildDailyLedgers>[number]) => {
  const payload = serializePayrollArchive(ledger);
  downloadTextFile(`nomina-${ledger.date}.json`, "application/json;charset=utf-8", JSON.stringify(payload, null, 2));
};

const exportLedgerPdf = (ledger: ReturnType<typeof buildDailyLedgers>[number]) => {
  const rows = ledger.orders
    .map((o) => `
      <tr>
        <td>#${o.id}</td><td>${escapeCell(o.clientName)}</td><td>${escapeCell(o.route)}</td>
        <td>${fmt(o.totalAmount)}</td><td>${fmt(o.amountPaid)}</td><td>${fmt(o.totalAmount - o.amountPaid)}</td>
      </tr>
    `)
    .join("");
  const productRows = ledger.productsSold
    .map((product) => `<tr><td>${escapeCell(product.name)}</td><td>${product.quantity}</td><td>${fmt(product.revenue)}</td></tr>`)
    .join("");
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return;
  win.document.write(`
    <html><head><meta charset="utf-8" /><title>Nómina ${ledger.date}</title>
    <style>body{font-family:Arial,sans-serif;padding:32px;color:#111}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}.totals{margin-top:18px;text-align:right;font-weight:bold}</style>
    </head><body>
    <h1>Nómina diaria ${ledger.date}</h1>
    <table><thead><tr><th>Pedido</th><th>Cliente</th><th>Ruta</th><th>Total</th><th>Abonado</th><th>Saldo</th></tr></thead><tbody>${rows}</tbody></table>
    <h2>Productos vendidos</h2>
    <table><thead><tr><th>Producto</th><th>Cantidad</th><th>Ganancia bruta</th></tr></thead><tbody>${productRows}</tbody></table>
    <div class="totals">Ganancia bruta ${fmt(ledger.grossProfit)} | Recaudado ${fmt(ledger.collected)} | Pendiente ${fmt(ledger.pending)}</div>
    </body></html>
  `);
  win.document.close();
  win.print();
};

// ── Root App ──────────────────────────────────────────────────
export default function App() {
  const [users, setUsers] = useState<UserAccount[]>(USERS);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS.map(normalizeOrderPayment));
  const [notifications, setNotifications] = useState<Notification[]>(INITIAL_NOTIFICATIONS);
  const [pettyCashLoans, setPettyCashLoans] = useState<PettyCashLoan[]>(INITIAL_PETTY_CASH);
  const [restaurantDishes, setRestaurantDishes] = useState<RestaurantDish[]>(INITIAL_DISHES);
  const [activeView, setActiveView] = useState<PermissionKey>("dashboard");
  const [loginError, setLoginError] = useState("");
  const [abonoModal, setAbonoModal] = useState<string | null>(null);
  const [abonoAmount, setAbonoAmount] = useState("");
  const [toast, setToast] = useState("");
  const [payrollRefreshTick, setPayrollRefreshTick] = useState(0);
  const [deletedPayrollDates, setDeletedPayrollDates] = useState<string[]>([]);

  useEffect(() => {
    async function loadBackendData() {
      try {
        const workerResult = await apiGetWorkers();
        if (workerResult.workers.length > 0) {
          setUsers([USERS[0], ...workerResult.workers]);
        } else {
          const seededWorkers = await Promise.all(USERS.filter((user) => user.role !== "admin").map(apiSaveWorker));
          setUsers([USERS[0], ...seededWorkers]);
        }

        const productResult = await apiGetProducts();
        if (productResult.products.length > 0) {
          setRestaurantDishes(productResult.products);
        } else {
          const seededProducts = await Promise.all(INITIAL_DISHES.map(apiSaveProduct));
          setRestaurantDishes(seededProducts);
        }

        const orderResult = await apiGetOrders();
        if (orderResult.orders.length > 0) {
          setOrders(orderResult.orders.map(normalizeOrderPayment));
        } else {
          const seededOrders = await Promise.all(INITIAL_ORDERS.map((order) => apiSaveOrder(normalizeOrderPayment(order))));
          setOrders(seededOrders.map(normalizeOrderPayment));
        }

        const pettyCashResult = await apiGetPettyCash();
        if (pettyCashResult.loans.length > 0) {
          setPettyCashLoans(pettyCashResult.loans);
        } else {
          const seededLoans = await Promise.all(INITIAL_PETTY_CASH.map(apiSavePettyCash));
          setPettyCashLoans(seededLoans);
        }
      } catch (error) {
        console.error(error);
        setToast("No se pudo sincronizar con Django. Revisa que el backend este activo.");
      }
    }

    loadBackendData();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const timer = window.setInterval(() => setPayrollRefreshTick((tick) => tick + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const ledgers = buildDailyLedgers(orders);
    const archives = ledgers.map(serializePayrollArchive);
    const automaticArchives = ledgers.filter((ledger) => ledger.isAutomatic).map(serializePayrollArchive);
    window.localStorage.setItem("deliveryjose-daily-payroll-json", JSON.stringify(archives));
    window.localStorage.setItem("deliveryjose-automatic-payrolls", JSON.stringify(automaticArchives));
  }, [orders, payrollRefreshTick]);

  const pushNotification = (n: Omit<Notification, "id" | "read">) =>
    setNotifications((prev) => [{ ...n, id: `n${Date.now()}`, read: false }, ...prev]);

  const handleLogin = (username: string, password: string) => {
    const user = users.find((u) => u.username === username && u.password === password);
    if (user) { setCurrentUser(user); setLoginError(""); setActiveView("dashboard"); }
    else setLoginError("Usuario o contraseña incorrectos");
  };

  const handleLogout = () => { setCurrentUser(null); setActiveView("dashboard"); };

  const saveWorkerProfile = async (profile: UserAccount) => {
    const saved = await apiSaveWorker(profile);
    setUsers((prev) => {
      const exists = prev.some((user) => user.id === saved.id);
      if (exists) return prev.map((user) => user.id === saved.id ? saved : user);
      return [...prev, saved];
    });
  };

  const deleteWorkerProfile = async (workerId: string) => {
    await apiDeleteWorker(workerId);
    setUsers((prev) => prev.filter((user) => user.id !== workerId || user.role === "admin"));
    setToast("Trabajador eliminado correctamente.");
  };

  const saveDish = async (dish: RestaurantDish) => {
    const saved = await apiSaveProduct(dish);
    setRestaurantDishes((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      return exists ? prev.map((item) => item.id === saved.id ? saved : item) : [...prev, saved];
    });
    setOrders((prev) => prev.map((order) => syncOrderItemWithDish(order, saved)));
    setToast("Plato guardado correctamente.");
  };

  const deleteDish = async (dishId: string) => {
    await apiDeleteProduct(dishId);
    setRestaurantDishes((prev) => prev.filter((item) => item.id !== dishId));
    setToast("Plato eliminado correctamente.");
  };

  const saveOrder = async (order: Order) => {
    if (!currentUser) return;
    const normalized = normalizeOrderPayment(await apiSaveOrder(order));
    const exists = orders.some((item) => item.id === order.id);
    setOrders((prev) =>
      exists
        ? prev.map((item) => item.id === normalized.id ? normalized : item)
        : [normalized, ...prev]
    );
    pushNotification({
      type: "order_change",
      workerId: currentUser.id,
      workerName: currentUser.name,
      workerRole: currentUser.role,
      description: exists
        ? `Actualizo el pedido #${normalized.id} de ${normalized.clientName}`
        : `Agrego el pedido #${normalized.id} de ${normalized.clientName}`,
      timestamp: timestamp(),
      orderId: normalized.id,
    });
  };

  const deleteOrder = async (orderId: string) => {
    if (!currentUser) return;
    const order = orders.find((item) => item.id === orderId);
    await apiDeleteOrder(orderId);
    setOrders((prev) => prev.filter((item) => item.id !== orderId));
    setToast("Pedido eliminado correctamente.");
    if (order) {
      pushNotification({
        type: "order_change",
        workerId: currentUser.id,
        workerName: currentUser.name,
        workerRole: currentUser.role,
        description: `Elimino el pedido #${order.id} de ${order.clientName}`,
        timestamp: timestamp(),
        orderId,
      });
    }
  };

  const assignRoute = async (workerId: string, route: string, orderIds: string[]) => {
    if (!currentUser) return;
    const worker = users.find((user) => user.id === workerId);
    if (!worker) return;
    const result = await apiAssignRoute(workerId, route, orderIds);
    setUsers((prev) => prev.map((user) => user.id === workerId ? { ...user, route } : user));
    setOrders((prev) =>
      prev.map((order) => result.orders.find((updated) => updated.id === order.id) ?? order)
    );
    pushNotification({
      type: "route_assignment",
      workerId: currentUser.id,
      workerName: currentUser.name,
      workerRole: currentUser.role,
      description: `Asigno ${orderIds.length} pedidos a ${worker.name} en ${route}`,
      timestamp: timestamp(),
      orderId: orderIds[0] ?? "",
    });
  };

  const applyAbono = async (orderId: string, amount: number) => {
    if (!currentUser) return;
    const saved = normalizeOrderPayment(await apiRegisterPayment(orderId, amount));
    setOrders((prev) =>
      prev.map((o) => o.id === orderId ? saved : o)
    );
    const o = orders.find((x) => x.id === orderId);
    if (o) {
      const newPaid = o.amountPaid + amount;
      const isPaid = newPaid >= o.totalAmount;
      pushNotification({
        type: isPaid ? "payment" : "abono",
        workerId: currentUser.id, workerName: currentUser.name, workerRole: currentUser.role,
        description: isPaid
          ? `Pago completo de ${fmt(amount)} para ${o.clientName} — Pedido #${orderId}`
          : `Abono de ${fmt(amount)} para ${o.clientName} — Pedido #${orderId}`,
        timestamp: timestamp(), orderId,
      });
    }
    setAbonoModal(null);
    setAbonoAmount("");
  };

  const createPettyCashLoan = async (loan: Omit<PettyCashLoan, "id" | "createdAt" | "payments">) => {
    if (!currentUser) return;
    const nextLoan = await apiSavePettyCash({
      ...loan,
      id: `pc${Date.now()}`,
      createdAt: timestamp(),
      payments: [],
    });
    setPettyCashLoans((prev) => [nextLoan, ...prev]);
    pushNotification({
      type: "petty_cash",
      workerId: currentUser.id,
      workerName: currentUser.name,
      workerRole: currentUser.role,
      description: `${loan.workerName} registro prestamo de caja chica por ${fmt(loan.amount)}`,
      timestamp: timestamp(),
      orderId: nextLoan.id,
    });
  };

  const payPettyCashLoan = async (loanId: string, amount: number) => {
    if (!currentUser) return;
    const saved = await apiPayPettyCash(loanId, amount, currentUser);
    setPettyCashLoans((prev) =>
      prev.map((loan) => loan.id === loanId ? saved : loan)
    );
  };

  const deletePayroll = async (date: string) => {
    const payrolls = await apiGetPayrolls();
    const payroll = payrolls.payrolls.find((item) => item.date === date);
    if (payroll) await apiDeletePayroll(payroll.id);
    setDeletedPayrollDates((prev) => Array.from(new Set([...prev, date])));
    setToast("Nomina eliminada correctamente.");
  };

  const unread = notifications.filter((n) => !n.read).length;
  const canView = (permission: PermissionKey) => hasPermission(currentUser!, permission);

  if (!currentUser) return <LoginPage onLogin={handleLogin} error={loginError} />;

  return (
    <div className="min-h-screen bg-[#0d1117] text-slate-200 flex flex-col" style={{ fontFamily: "'Inter', sans-serif" }}>
      {/* Top bar */}
      <header className="h-14 border-b border-white/[0.07] bg-[#0d1117]/95 backdrop-blur sticky top-0 z-50 flex items-center px-6 gap-4">
        <div className="flex items-center gap-2.5 mr-6">
          <div className="w-7 h-7 bg-orange-500 rounded-lg flex items-center justify-center">
            <Truck className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-bold text-white tracking-tight" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.1rem", letterSpacing: "0.02em" }}>
            DeliveryJOSE
          </span>
        </div>
        <div className="flex-1" />
        <span className={`text-xs px-2 py-0.5 rounded border font-mono ${roleColors[currentUser.role]}`}>
          {roleLabel[currentUser.role]}
        </span>
        <span className="text-sm text-slate-400">{currentUser.name}</span>
        {currentUser.role === "admin" && (
          <button
            onClick={() => setActiveView("notifications")}
            className="relative p-1.5 hover:bg-white/10 rounded-lg transition-colors"
          >
            <Bell className="w-4 h-4 text-slate-400" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-orange-500 rounded-full text-[9px] flex items-center justify-center font-bold text-white">
                {unread}
              </span>
            )}
          </button>
        )}
        <button onClick={handleLogout} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-200 transition-colors">
          <LogOut className="w-3.5 h-3.5" /> Salir
        </button>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-48 border-r border-white/[0.07] py-5 px-3 shrink-0">
          <SideNav user={currentUser} active={activeView} onNav={setActiveView} unread={unread} />
        </aside>

        {/* Content */}
        <main className="flex-1 overflow-auto p-6">
          {activeView === "dashboard" && canView("dashboard") && <Dashboard user={currentUser} orders={orders} notifications={notifications} onNav={setActiveView} />}
          {activeView === "pedidos" && canView("pedidos") && <OrdersView orders={orders} users={users} dishes={restaurantDishes} onSave={saveOrder} onDelete={deleteOrder} />}
          {activeView === "restaurante" && canView("restaurante") && (
            <RestaurantView dishes={restaurantDishes} onSave={saveDish} onDelete={deleteDish} />
          )}
          {activeView === "asignar_recorrido" && canView("asignar_recorrido") && (
            <AssignRouteView users={users} orders={orders} onAssign={assignRoute} />
          )}
          {activeView === "mi_ruta" && canView("mi_ruta") && (
            <DeliveryView
              user={currentUser}
              orders={orders}
              onOpenAbono={(id) => { setAbonoModal(id); setAbonoAmount(""); }}
            />
          )}
          {activeView === "comedor" && canView("comedor") && <DiningView orders={orders} />}
          {activeView === "contable" && canView("contable") && (
            <AccountingView
              orders={orders}
              loans={pettyCashLoans}
              onApplyAbono={(orderId, amount) => applyAbono(orderId, amount)}
            />
          )}
          {activeView === "nominas" && canView("nominas") && (
            <PayrollView orders={orders} deletedDates={deletedPayrollDates} onDelete={deletePayroll} />
          )}
          {activeView === "caja_chica" && canView("caja_chica") && (
            <PettyCashView
              user={currentUser}
              users={users}
              loans={pettyCashLoans}
              onCreate={createPettyCashLoan}
              onPay={payPettyCashLoan}
            />
          )}
          {activeView === "workers" && canView("workers") && (
            <WorkersAdminView
              users={users}
              onSave={saveWorkerProfile}
              onDelete={deleteWorkerProfile}
            />
          )}
          {activeView === "notifications" && canView("notifications") && (
            <NotificationsView
              notifications={notifications}
              onMarkAllRead={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
            />
          )}
          {!canView(activeView) && <AccessDenied />}
        </main>
      </div>

      {/* Abono Modal */}
      {abonoModal && (() => {
        const order = orders.find((o) => o.id === abonoModal);
        if (!order) return null;
        const remaining = order.totalAmount - order.amountPaid;
        const amt = Number(abonoAmount);
        return (
          <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4">
            <div className="bg-[#161b22] border border-white/10 rounded-2xl w-full max-w-sm p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-semibold text-white" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.2rem" }}>
                  Registrar Abono / Pago
                </h3>
                <button onClick={() => setAbonoModal(null)} className="text-slate-500 hover:text-slate-200 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-white/5 rounded-xl p-4 mb-5 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Cliente</span>
                  <span className="text-white font-medium">{order.clientName}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Total pedido</span>
                  <span className="font-mono text-white">{fmt(order.totalAmount)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Ya pagado</span>
                  <span className="font-mono text-green-400">{fmt(order.amountPaid)}</span>
                </div>
                <div className="flex justify-between text-sm font-medium border-t border-white/10 pt-2">
                  <span className="text-slate-300">Saldo pendiente</span>
                  <span className="font-mono text-orange-400">{fmt(remaining)}</span>
                </div>
              </div>
              <div className="mb-5">
                <label className="block text-sm text-slate-400 mb-1.5">Monto a abonar (₡)</label>
                <input
                  type="number"
                  value={abonoAmount}
                  onChange={(e) => setAbonoAmount(e.target.value)}
                  max={remaining}
                  min={1}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white font-mono focus:outline-none focus:border-orange-500 transition-colors"
                  placeholder="0"
                  autoFocus
                />
                {amt > 0 && amt < remaining && (
                  <p className="text-xs text-slate-500 mt-1.5 font-mono">
                    Quedará pendiente: {fmt(remaining - amt)}
                  </p>
                )}
                {amt >= remaining && amt > 0 && (
                  <p className="text-xs text-green-400 mt-1.5 font-mono">
                    ✓ Pago completo — pedido se marcará como pagado
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setAbonoModal(null)}
                  className="flex-1 py-2.5 rounded-lg border border-white/10 text-sm text-slate-400 hover:bg-white/5 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => { if (amt > 0) applyAbono(abonoModal, Math.min(amt, remaining)); }}
                  disabled={!amt || amt <= 0}
                  className="flex-1 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {toast && (
        <div className="fixed right-5 bottom-5 z-[60] rounded-xl border border-green-500/30 bg-green-500/15 px-4 py-3 text-sm font-semibold text-green-200 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

// ── Login Page ────────────────────────────────────────────────
function LoginPage({ onLogin, error }: { onLogin: (u: string, p: string) => void; error: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);

  const submit = () => onLogin(username, password);

  return (
    <div className="min-h-screen bg-[#0d1117] flex">
      {/* Left accent panel */}
      <div className="hidden lg:flex flex-col justify-between w-80 bg-orange-500 p-10">
        <div>
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center mb-8">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-white font-black leading-none mb-4" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "3.5rem" }}>
            DELIVERY<br />JOSE
          </h1>
          <p className="text-orange-100/80 text-sm leading-relaxed">
            Sistema de gestión de entregas y pedidos. Control completo de rutas, pagos y reportes diarios.
          </p>
        </div>
        <div className="space-y-2">
          {[
            ["Rutas asignadas", "Control por trabajador"],
            ["Gestión de deudas", "Abonos y seguimiento"],
            ["Reportes diarios", "Contabilidad en tiempo real"],
          ].map(([title, desc]) => (
            <div key={title} className="flex items-center gap-3">
              <div className="w-1.5 h-1.5 bg-white/60 rounded-full" />
              <div>
                <p className="text-white text-sm font-medium">{title}</p>
                <p className="text-orange-100/60 text-xs">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right login form */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center">
              <Truck className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-white text-lg" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>DeliveryJOSE</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-1" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
            Iniciar Sesión
          </h2>
          <p className="text-slate-500 text-sm mb-8">Ingresa tus credenciales para continuar</p>

          <div className="space-y-4">
            <div>
              <label className="block text-sm text-slate-400 mb-1.5">Usuario</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                  className="w-full bg-[#161b22] border border-white/10 rounded-xl pl-10 pr-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-orange-500 transition-colors"
                  placeholder="nombre de usuario"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm text-slate-400 mb-1.5">Contraseña</label>
              <div className="relative">
                <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                  className="w-full bg-[#161b22] border border-white/10 rounded-xl pl-10 pr-10 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-orange-500 transition-colors"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            <button
              onClick={submit}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-xl transition-colors"
            >
              Ingresar al sistema
            </button>
          </div>

          <div className="mt-6 pt-5 border-t border-white/[0.07]">
            <p className="text-xs text-slate-600 mb-3 font-mono">CUENTAS DE PRUEBA</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["admin", "admin123", "Administrador"],
                ["gestor1", "gestor123", "Gestión Pedidos"],
                ["trab1", "trab123", "Trabajador Norte"],
                ["trab2", "trab456", "Trabajador Sur"],
                ["trab3", "trab789", "Trabajador R3"],
                ["trab4", "trab987", "Trabajador R4"],
                ["comedor1", "com123", "Comedor"],
                ["conta1", "con123", "Contabilidad"],
              ].map(([u, p, label]) => (
                <button
                  key={u}
                  onClick={() => { setUsername(u); setPassword(p); }}
                  className="text-left px-3 py-2 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] rounded-lg transition-colors group"
                >
                  <p className="text-xs text-slate-300 group-hover:text-white transition-colors">{label}</p>
                  <p className="text-xs text-slate-600 font-mono">{u}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Side Navigation ───────────────────────────────────────────
function SideNav({ user, active, onNav, unread }: {
  user: UserAccount; active: PermissionKey; onNav: (v: PermissionKey) => void; unread: number;
}) {
  const items = [
    { view: "dashboard", label: "Dashboard", icon: BarChart2, roles: ["admin", "trabajador", "gestor_pedidos", "comedor", "contable"] as Role[] },
    { view: "pedidos", label: "Pedidos", icon: Package, roles: ["admin", "gestor_pedidos"] as Role[] },
    { view: "restaurante", label: "Restaurante", icon: Utensils, roles: ["admin", "gestor_pedidos", "comedor"] as Role[] },
    { view: "asignar_recorrido", label: "Asignar recorrido", icon: Route, roles: ["admin", "gestor_pedidos", "contable"] as Role[] },
    { view: "mi_ruta", label: "Mi Ruta", icon: Truck, roles: ["admin", "trabajador"] as Role[] },
    { view: "comedor", label: "Comedor", icon: ChefHat, roles: ["admin", "comedor"] as Role[] },
    { view: "contable", label: "Contabilidad", icon: DollarSign, roles: ["admin", "contable"] as Role[] },
    { view: "nominas", label: "Nóminas", icon: CalendarClock, roles: ["admin", "contable"] as Role[] },
    { view: "caja_chica", label: "Caja Chica", icon: WalletCards, roles: ["admin", "trabajador", "contable"] as Role[] },
    { view: "workers", label: "Trabajadores", icon: UserPlus, roles: ["admin"] as Role[] },
    { view: "notifications", label: "Bandeja", icon: Bell, roles: ["admin"] as Role[] },
  ].filter((item) => hasPermission(user, item.view as PermissionKey));

  return (
    <nav className="space-y-0.5">
      {items.map(({ view, label, icon: Icon }) => {
        const isActive = active === view;
        return (
          <button
            key={view}
            onClick={() => onNav(view as PermissionKey)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all text-left ${
              isActive
                ? "bg-orange-500/15 text-orange-400 font-medium"
                : "text-slate-500 hover:text-slate-200 hover:bg-white/5"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
            {view === "notifications" && unread > 0 && (
              <span className="ml-auto w-5 h-5 bg-orange-500 rounded-full text-[9px] flex items-center justify-center font-bold text-white">
                {unread}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

// ── Dashboard ─────────────────────────────────────────────────
function Dashboard({ user, orders, notifications, onNav }: {
  user: UserAccount; orders: Order[]; notifications: Notification[]; onNav: (v: PermissionKey) => void;
}) {
  const [showPending, setShowPending] = useState(false);
  const myOrders = user.role === "trabajador" ? orders.filter((o) => o.assignedTo === user.id) : orders;
  const pendingOrders = myOrders.filter(hasPendingBalance);
  const totalRevenue = myOrders.reduce((s, o) => s + o.amountPaid, 0);
  const pendingDebt = pendingOrders.reduce((s, o) => s + balanceDue(o), 0);

  const stats = [
    { label: "Total Pedidos", value: myOrders.length, color: "text-blue-400", ring: "ring-blue-500/20" },
    { label: "Pagados", value: myOrders.filter((o) => o.paymentStatus === "paid").length, color: "text-green-400", ring: "ring-green-500/20" },
    { label: "Por cobrar", value: pendingOrders.length, color: "text-red-400", ring: "ring-red-500/20" },
    { label: "Recaudado", value: fmt(totalRevenue), color: "text-orange-400", ring: "ring-orange-500/20" },
  ];

  return (
    <div>
      <div className="mb-7">
        <h1 className="text-white font-black mb-0.5" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
          Bienvenido, {user.name.split(" ")[0]}
        </h1>
        <p className="text-slate-500 text-sm">
          {new Date().toLocaleDateString("es-CR", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {stats.map((s) => (
          <div key={s.label} className={`bg-[#161b22] border border-white/[0.07] rounded-xl p-4 ring-1 ${s.ring}`}>
            <p className="text-xs text-slate-500 mb-1.5 font-mono uppercase tracking-wide">{s.label}</p>
            <p className={`font-black font-mono ${s.color}`} style={{ fontSize: "1.6rem" }}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Pending debt bar */}
      {pendingDebt > 0 && (
        <div className="mb-6 bg-red-500/10 border border-red-500/20 rounded-xl overflow-hidden">
          <button
            onClick={() => setShowPending((prev) => !prev)}
            className="w-full p-4 flex items-center gap-4 text-left"
          >
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-red-300">Deuda y pagos parciales por cobrar</p>
              <p className="text-xs text-red-400/60 mt-0.5">
                {pendingOrders.length} clientes con saldo pendiente
              </p>
            </div>
            <span className="font-mono font-bold text-red-400 text-lg">{fmt(pendingDebt)}</span>
            <ChevronRight className={`w-4 h-4 text-red-300 transition-transform ${showPending ? "rotate-90" : ""}`} />
          </button>
          {showPending && (
            <div className="border-t border-red-500/20 divide-y divide-red-500/10">
              {pendingOrders.map((order) => (
                <div key={order.id} className="px-4 py-3 grid gap-2 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
                  <div>
                    <p className="text-sm font-semibold text-white">{order.clientName}</p>
                    <p className="text-xs text-red-200/60 font-mono">Inicio deuda: {order.createdAt} | #{order.id}</p>
                  </div>
                  <span className="text-xs font-mono text-green-300">Abonado {fmt(order.amountPaid)}</span>
                  <span className="text-xs font-mono text-red-300">Saldo {fmt(balanceDue(order))}</span>
                  <PayBadge status={order.paymentStatus} isDebtor={hasPendingBalance(order)} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Admin: recent notifications */}
      {user.role === "admin" && (
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07]">
            <h3 className="font-semibold text-white text-sm">Actividad reciente</h3>
            <button onClick={() => onNav("notifications")} className="text-xs text-orange-400 hover:text-orange-300 transition-colors">
              Ver todo →
            </button>
          </div>
          <div className="divide-y divide-white/[0.04]">
            {notifications.slice(0, 5).map((n) => (
              <NotifRow key={n.id} n={n} />
            ))}
            {notifications.length === 0 && (
              <p className="text-center text-slate-600 text-sm py-8">Sin actividad registrada</p>
            )}
          </div>
        </div>
      )}

      {/* Worker: quick route summary */}
      {user.role === "trabajador" && (
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
          <h3 className="font-semibold text-white text-sm mb-3">Tu ruta hoy — {user.route}</h3>
          <div className="space-y-2">
            {myOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between text-sm">
                <span className="text-slate-300">{o.clientName}</span>
                <div className="flex items-center gap-2">
                  <PayBadge status={o.paymentStatus} isDebtor={hasPendingBalance(o)} />
                  <span className="font-mono text-slate-400 text-xs">{fmt(o.totalAmount)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Orders View (Gestión de Pedidos) ──────────────────────────
interface OrderFormState {
  id: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  observations: string;
  route: string;
  assignedTo: string;
  items: FoodItem[];
  dishSearch: string;
  amountPaid: string;
}

const blankOrderForm = (orders: Order[]): OrderFormState => ({
  id: `P${String(orders.length + 1).padStart(3, "0")}`,
  clientName: "",
  clientPhone: "",
  clientAddress: "",
  observations: "",
  route: "",
  assignedTo: "",
  items: [],
  dishSearch: "",
  amountPaid: "0",
});

const orderToForm = (order: Order): OrderFormState => ({
  id: order.id,
  clientName: order.clientName,
  clientPhone: order.clientPhone ?? "",
  clientAddress: order.clientAddress,
  observations: order.observations,
  route: order.route,
  assignedTo: order.assignedTo,
  items: order.items,
  dishSearch: "",
  amountPaid: String(order.amountPaid),
});

function OrdersView({ orders, users, dishes, onSave, onDelete }: {
  orders: Order[];
  users: UserAccount[];
  dishes: RestaurantDish[];
  onSave: (order: Order) => void;
  onDelete: (orderId: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | "paid" | "partial" | "unpaid">("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState<OrderFormState>(() => blankOrderForm(orders));
  const [message, setMessage] = useState("");
  const isEditing = orders.some((order) => order.id === form.id);
  const workers = users.filter((user) => user.role === "trabajador" && user.permissions.includes("mi_ruta"));
  const workerName = (workerId: string) => users.find((user) => user.id === workerId)?.name ?? "Sin trabajador";
  const dishMatches = dishes
    .filter((dish) => {
      const query = form.dishSearch.trim().toLowerCase();
      if (!query) return true;
      return [dish.name, dish.category].some((field) => field.toLowerCase().includes(query));
    })
    .slice(0, 8);
  const clients = Array.from(
    orders.reduce((map, order) => {
      if (!map.has(order.clientName)) map.set(order.clientName, order);
      return map;
    }, new Map<string, Order>())
  ).map(([, order]) => order);

  useEffect(() => {
    setForm((prev) => {
      let changed = false;
      const items = prev.items.map((item) => {
        const dish = item.dishId ? dishes.find((candidate) => candidate.id === item.dishId) : undefined;
        if (!dish || (item.name === dish.name && item.category === dish.category && item.price === dish.price)) return item;
        changed = true;
        return { ...item, name: dish.name, category: dish.category, price: dish.price };
      });
      return changed ? { ...prev, items } : prev;
    });
  }, [dishes]);

  const filtered = orders.filter((o) => {
    if (filter === "paid" && o.paymentStatus !== "paid") return false;
    if (filter === "partial" && o.paymentStatus !== "partial") return false;
    if (filter === "unpaid" && o.paymentStatus !== "unpaid") return false;
    const query = search.toLowerCase();
    if (query && ![o.clientName, o.clientAddress, o.id, o.route, o.clientPhone ?? ""].some((field) => field.toLowerCase().includes(query))) return false;
    return true;
  });

  const fillClient = (clientName: string) => {
    const client = clients.find((item) => item.clientName === clientName);
    if (!client) return;
    setForm((prev) => ({
      ...prev,
      clientName: client.clientName,
      clientPhone: client.clientPhone ?? "",
      clientAddress: client.clientAddress,
    }));
  };

  const addDishToOrder = (dish: RestaurantDish) => {
    setForm((prev) => {
      const exists = prev.items.some((item) => item.dishId === dish.id);
      return {
        ...prev,
        dishSearch: "",
        items: exists
          ? prev.items.map((item) => item.dishId === dish.id ? { ...item, quantity: item.quantity + 1 } : item)
          : [...prev.items, { dishId: dish.id, name: dish.name, category: dish.category, price: dish.price, quantity: 1 }],
      };
    });
  };

  const updateOrderItem = (index: number, changes: Partial<FoodItem>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item),
    }));
  };

  const removeOrderItem = (index: number) => {
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, itemIndex) => itemIndex !== index) }));
  };

  const submit = () => {
    const items = form.items
      .map((item) => ({
        ...item,
        quantity: Math.max(Number(item.quantity) || 1, 1),
        price: Math.max(Number(item.price) || 0, 0),
      }))
      .filter((item) => item.name && item.price > 0);
    const totalAmount = items.reduce((sum, item) => sum + item.quantity * item.price, 0);
    const amountPaid = Math.min(Math.max(Number(form.amountPaid) || 0, 0), totalAmount);
    if (!form.clientName.trim() || !form.clientAddress.trim() || items.length === 0 || totalAmount <= 0) {
      setMessage("Completa cliente, direccion y al menos un producto valido.");
      return;
    }
    if (form.clientPhone.trim() && !/^\d{10}$/.test(form.clientPhone.trim())) {
      setMessage("El telefono del cliente debe tener exactamente 10 numeros.");
      return;
    }
    const existing = orders.find((order) => order.id === form.id);
    onSave({
      ...(existing ?? {}),
      id: form.id.trim() || `P${Date.now()}`,
      clientName: form.clientName.trim().slice(0, 80),
      clientPhone: form.clientPhone.trim(),
      clientAddress: form.clientAddress.trim().slice(0, 120),
      observations: form.observations.trim().slice(0, 240),
      route: form.route.trim(),
      assignedTo: form.assignedTo,
      items,
      totalAmount,
      amountPaid,
      paymentStatus: paymentStatusFromAmount(amountPaid, totalAmount),
      isDebtor: amountPaid < totalAmount,
      paymentHistory: existing?.paymentHistory ?? [],
      deliveryStatus: existing?.deliveryStatus ?? "pending",
      paymentCommitment: existing?.paymentCommitment ?? "",
      createdAt: existing?.createdAt ?? timestamp(),
    } as Order);
    setMessage(isEditing ? "Pedido actualizado. Comedor vera el cambio en vivo." : "Pedido agregado. Comedor vera el resumen actualizado.");
    setForm(blankOrderForm(orders));
  };

  const editOrder = (order: Order) => {
    setForm(orderToForm(order));
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeOrder = (order: Order) => {
    const ok = window.confirm(`Eliminar el pedido #${order.id} de ${order.clientName}? Esta accion actualizara comedor y reportes.`);
    if (!ok) return;
    onDelete(order.id);
    if (form.id === order.id) setForm(blankOrderForm(orders));
    setMessage("Pedido eliminado.");
  };

  return (
    <div>
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            Gestión de Pedidos
          </h1>
          <p className="text-slate-500 text-sm">{filtered.length} pedidos encontrados</p>
        </div>
        <button
          onClick={() => { setForm(blankOrderForm(orders)); setMessage(""); }}
          className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600"
        >
          <Plus className="w-4 h-4" />
          Agregar pedido
        </button>
      </div>

      <section className="mb-5 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="flex items-center gap-2 mb-4">
          <ClipboardList className="w-4 h-4 text-orange-400" />
          <h2 className="text-sm font-semibold text-white">{isEditing ? "Actualizar pedido" : "Agregar pedido"}</h2>
        </div>
        <div className="grid lg:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Cliente guardado</span>
            <select onChange={(e) => fillClient(e.target.value)} defaultValue="" className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              <option value="" className="bg-[#161b22]">Seleccionar</option>
              {clients.map((client) => (
                <option key={client.clientName} value={client.clientName} className="bg-[#161b22]">
                  {client.clientName} ({orders.filter((order) => order.clientName === client.clientName).length})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Cliente</span>
            <input maxLength={80} value={form.clientName} onChange={(e) => setForm((prev) => ({ ...prev, clientName: e.target.value.slice(0, 80) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Telefono</span>
            <input inputMode="numeric" maxLength={10} value={form.clientPhone} onChange={(e) => setForm((prev) => ({ ...prev, clientPhone: onlyDigits(e.target.value).slice(0, 10) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Direccion</span>
            <input maxLength={120} value={form.clientAddress} onChange={(e) => setForm((prev) => ({ ...prev, clientAddress: e.target.value.slice(0, 120) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Ruta</span>
            <select value={form.route} onChange={(e) => setForm((prev) => ({ ...prev, route: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              <option value="" className="bg-[#161b22]">Seleccionar recorrido</option>
              {ROUTE_OPTIONS.map((route) => (
                <option key={route} value={route} className="bg-[#161b22]">{route}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Trabajador asignado</span>
            <select value={form.assignedTo} onChange={(e) => setForm((prev) => ({ ...prev, assignedTo: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              <option value="" className="bg-[#161b22]">Sin asignar</option>
              {workers.map((worker) => (
                <option key={worker.id} value={worker.id} className="bg-[#161b22]">{worker.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Abonado</span>
            <input type="number" value={form.amountPaid} onChange={(e) => setForm((prev) => ({ ...prev, amountPaid: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <div className="lg:col-span-4">
            <span className="text-xs text-slate-500">Buscar plato del restaurante</span>
            <input
              value={form.dishSearch}
              onChange={(e) => setForm((prev) => ({ ...prev, dishSearch: e.target.value }))}
              placeholder="Buscar por plato o catalogo"
              className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
            />
            <div className="mt-2 grid md:grid-cols-2 xl:grid-cols-4 gap-2">
              {dishMatches.map((dish) => (
                <button key={dish.id} onClick={() => addDishToOrder(dish)} className="rounded-lg border border-white/[0.07] bg-black/10 px-3 py-2 text-left hover:border-orange-500/50">
                  <p className="text-sm font-semibold text-white">{dish.name}</p>
                  <p className="text-xs text-slate-500">{dish.category} | {fmt(dish.price)}</p>
                </button>
              ))}
            </div>
            <div className="mt-3 rounded-lg border border-white/[0.07] overflow-hidden">
              <div className="grid grid-cols-[1fr_90px_110px_44px] gap-2 bg-white/[0.03] px-3 py-2 text-xs font-mono uppercase text-slate-500">
                <span>Producto</span>
                <span>Cant.</span>
                <span>Precio</span>
                <span />
              </div>
              {form.items.map((item, index) => (
                <div key={`${item.dishId ?? item.name}-${index}`} className="grid grid-cols-[1fr_90px_110px_44px] gap-2 border-t border-white/[0.05] px-3 py-2 items-center">
                  <div>
                    <p className="text-sm text-white">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.category ?? "Sin catalogo"}</p>
                  </div>
                  <input type="number" min={1} value={item.quantity} onChange={(e) => updateOrderItem(index, { quantity: Math.max(Number(e.target.value) || 1, 1) })} className="bg-black/20 border border-white/10 rounded-lg px-2 py-1.5 text-sm text-white" />
                  <input type="number" min={0} value={item.price} readOnly title="El precio se modifica en Restaurante" className="bg-black/20 border border-white/10 rounded-lg px-2 py-1.5 text-sm text-slate-400 cursor-not-allowed" />
                  <button onClick={() => removeOrderItem(index)} className="p-2 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10" title="Eliminar producto">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {form.items.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-slate-600">Agrega productos desde la busqueda.</div>
              )}
            </div>
          </div>
          <label className="block lg:col-span-4">
            <span className="text-xs text-slate-500">Observaciones</span>
            <textarea maxLength={240} value={form.observations} onChange={(e) => setForm((prev) => ({ ...prev, observations: e.target.value.slice(0, 240) }))} rows={2} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
        </div>
        {message && <div className="mt-3 rounded-lg border border-orange-500/20 bg-orange-500/10 px-3 py-2 text-sm text-orange-200">{message}</div>}
        <div className="mt-4 flex gap-2">
          <button onClick={submit} className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600">
            <Save className="w-4 h-4" />
            {isEditing ? "Guardar cambios" : "Crear pedido"}
          </button>
          {isEditing && (
            <button onClick={() => setForm(blankOrderForm(orders))} className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5">
              Cancelar
            </button>
          )}
        </div>
      </section>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente..."
          className="flex-1 bg-[#161b22] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-orange-500 transition-colors"
        />
        <div className="flex gap-1.5">
          {(["all", "paid", "partial", "unpaid"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                filter === f ? "bg-orange-500 text-white" : "bg-[#161b22] border border-white/10 text-slate-400 hover:text-slate-200"
              }`}
            >
              {f === "all" ? "Todos" : f === "paid" ? "Pagados" : f === "partial" ? "Parcial" : "Pendientes"}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {filtered.map((order) => (
          <div key={order.id} className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
            <button
              className="w-full px-4 py-4 flex items-center gap-3 hover:bg-white/[0.02] transition-colors text-left"
              onClick={() => setExpanded(expanded === order.id ? null : order.id)}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs text-slate-600">#{order.id}</span>
                  <PayBadge status={order.paymentStatus} isDebtor={hasPendingBalance(order)} />
                  <span className="text-xs text-slate-500">{order.route || "Sin recorrido"}</span>
                  <span className="text-xs text-slate-500">| {workerName(order.assignedTo)}</span>
                </div>
                <p className="font-semibold text-white">{order.clientName}</p>
                <p className="text-xs text-slate-500">{order.clientAddress}{order.clientPhone ? ` | ${order.clientPhone}` : ""}</p>
                <p className="text-xs text-slate-600 mt-1">Recorrido: {order.route || "Sin recorrido"} | Trabajador: {workerName(order.assignedTo)}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono font-bold text-white">{fmt(order.totalAmount)}</p>
                {order.totalAmount - order.amountPaid > 0 && (
                  <p className="text-xs text-orange-400 font-mono">Debe: {fmt(order.totalAmount - order.amountPaid)}</p>
                )}
              </div>
              <ChevronRight className={`w-4 h-4 text-slate-600 transition-transform shrink-0 ${expanded === order.id ? "rotate-90" : ""}`} />
            </button>

            {expanded === order.id && (
              <div className="border-t border-white/[0.05] px-4 py-4 bg-black/20">
                <div className="mb-3 flex flex-wrap gap-2">
                  <button onClick={() => editOrder(order)} className="inline-flex items-center gap-2 rounded-lg border border-blue-500/30 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-500/10">
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button onClick={() => removeOrder(order)} className="inline-flex items-center gap-2 rounded-lg border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/10">
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                </div>
                <div className="mb-3">
                  <p className="text-xs text-slate-500 font-mono mb-2 uppercase">Ítems del pedido</p>
                  <div className="space-y-1.5">
                    {order.items.map((item, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span className="text-slate-300">{item.name}</span>
                        <span className="text-slate-500 font-mono">{item.quantity} × {fmt(item.price)} = {fmt(item.quantity * item.price)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {order.observations && (
                  <div className="mb-3 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                    <p className="text-xs text-yellow-400 font-medium mb-0.5">Observaciones del cliente</p>
                    <p className="text-sm text-yellow-200/70">{order.observations}</p>
                  </div>
                )}
                {order.paymentHistory.length > 0 && (
                  <div>
                    <p className="text-xs text-slate-500 font-mono mb-2 uppercase">Historial de pagos</p>
                    {order.paymentHistory.map((ph) => (
                      <div key={ph.id} className="flex items-center justify-between text-xs mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className={ph.type === "pago_completo" ? "text-green-400" : "text-yellow-400"}>
                            {ph.type === "pago_completo" ? "✓ Pago completo" : "↑ Abono"}
                          </span>
                          <span className="text-slate-500">{ph.workerName}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-slate-300">{fmt(ph.amount)}</span>
                          <span className="text-slate-600 font-mono">{ph.timestamp}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-center py-16 text-slate-600">
            <Package className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p>No se encontraron pedidos</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Delivery / Worker Route View ──────────────────────────────
function DeliveryView({ user, orders, onOpenAbono }: {
  user: UserAccount;
  orders: Order[];
  onOpenAbono: (id: string) => void;
}) {
  const myOrders = user.role === "admin" ? orders : orders.filter((o) => o.assignedTo === user.id);
  const routeName = user.role === "admin" ? "Todas las rutas" : (user.route ?? "Sin ruta");

  const paid = myOrders.filter((o) => o.paymentStatus === "paid").length;
  const debtors = myOrders.filter(hasPendingBalance).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            {user.role === "admin" ? "Rutas y Repartidores" : "Mi Ruta"}
          </h1>
          <p className="text-slate-500 text-sm font-mono">{routeName} · {myOrders.length} entregas</p>
        </div>
        <div className="flex gap-3 text-center">
          <div className="bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-2">
            <p className="text-green-400 font-mono font-bold text-xl">{paid}</p>
            <p className="text-xs text-slate-500">Pagados</p>
          </div>
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2">
            <p className="text-red-400 font-mono font-bold text-xl">{debtors}</p>
            <p className="text-xs text-slate-500">Por cobrar</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {myOrders.map((order) => {
          const isPaid = order.paymentStatus === "paid";
          const debt = order.totalAmount - order.amountPaid;

          return (
            <div key={order.id} className={`rounded-xl border overflow-hidden ${isPaid ? "border-green-500/20 bg-green-500/5" : hasPendingBalance(order) ? "border-red-500/20 bg-[#161b22]" : "border-white/[0.07] bg-[#161b22]"}`}>
              <div className="p-4">
                {/* Header */}
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-xs text-slate-600">#{order.id}</span>
                      <PayBadge status={order.paymentStatus} isDebtor={hasPendingBalance(order)} />
                    </div>
                    <h3 className="font-semibold text-white">{order.clientName}</h3>
                    <p className="text-xs text-slate-500">{order.clientAddress}{order.clientPhone ? ` | ${order.clientPhone}` : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-white">{fmt(order.totalAmount)}</p>
                    {!isPaid && debt > 0 && (
                      <p className="text-xs font-mono text-orange-400">Debe: {fmt(debt)}</p>
                    )}
                    {order.amountPaid > 0 && !isPaid && (
                      <p className="text-xs font-mono text-green-400">Abonado: {fmt(order.amountPaid)}</p>
                    )}
                  </div>
                </div>

                {/* Portions for this route */}
                <div className="mb-3 bg-black/20 rounded-lg p-3 space-y-1.5">
                  <p className="text-xs font-mono text-slate-600 mb-2 uppercase tracking-wide">Porciones exactas a entregar</p>
                  {order.items.map((item, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <span className="text-sm text-slate-300">{item.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 font-mono">{fmt(item.price)} c/u</span>
                        <span className="bg-orange-500 text-white text-xs font-bold px-2 py-0.5 rounded font-mono">
                          {item.quantity}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {order.observations && (
                  <div className="mb-3 px-3 py-2 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                    <p className="text-xs text-yellow-400 font-medium">Obs: <span className="font-normal text-yellow-200/70">{order.observations}</span></p>
                  </div>
                )}

                {/* Action buttons */}
                {user.role !== "admin" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => onOpenAbono(order.id)}
                      disabled={isPaid}
                      title={isPaid ? "Pedido pagado en su totalidad" : "Registrar abono o pago"}
                      className="flex-1 py-2.5 rounded-lg border border-orange-500/30 text-orange-400 text-xs font-semibold hover:bg-orange-500/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      {isPaid ? "✓ Pagado completo" : "Registrar Pago"}
                    </button>
                  </div>
                )}
              </div>

              {/* Payment history table */}
              {order.paymentHistory.length > 0 && (
                <div className="border-t border-white/[0.05] px-4 py-3 bg-black/30">
                  <p className="text-xs font-mono text-slate-600 mb-2 uppercase">Registro de pagos</p>
                  <div className="space-y-1.5">
                    {order.paymentHistory.map((ph) => (
                      <div key={ph.id} className="grid grid-cols-3 text-xs">
                        <span className={ph.type === "pago_completo" ? "text-green-400" : "text-yellow-400"}>
                          {ph.type === "pago_completo" ? "✓ Completo" : "↑ Abono"}
                        </span>
                        <span className="text-center text-slate-400">{ph.workerName}</span>
                        <div className="text-right flex items-center justify-end gap-2">
                          <span className="font-mono text-slate-300">{fmt(ph.amount)}</span>
                          <span className="text-slate-600 font-mono">{ph.timestamp}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 pt-2 border-t border-white/[0.05] flex justify-between text-xs">
                    <span className="text-slate-500 font-mono">Total pagado</span>
                    <span className="font-mono font-bold text-green-400">{fmt(order.amountPaid)} / {fmt(order.totalAmount)}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {myOrders.length === 0 && (
          <div className="text-center py-16 text-slate-600">
            <Truck className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p>Sin entregas asignadas</p>
          </div>
        )}
      </div>
    </div>
  );
}

interface DishFormState {
  id: string;
  name: string;
  category: string;
  price: string;
}

const blankDishForm = (): DishFormState => ({ id: "", name: "", category: "Almuerzo", price: "" });

function RestaurantView({ dishes, onSave, onDelete }: {
  dishes: RestaurantDish[];
  onSave: (dish: RestaurantDish) => void;
  onDelete: (dishId: string) => void;
}) {
  const [form, setForm] = useState<DishFormState>(blankDishForm);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const isEditing = Boolean(form.id);
  const categories = Array.from(new Set([...dishes.map((dish) => dish.category), "Almuerzo", "Plato a la carta", "Entrada", "Bebida", "Postre"]));
  const filtered = dishes.filter((dish) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [dish.name, dish.category].some((field) => field.toLowerCase().includes(query));
  });

  const submit = () => {
    const name = form.name.trim();
    const category = form.category.trim();
    const price = Number(form.price);
    if (!name || !category || price <= 0) {
      setMessage("Completa plato, catalogo y precio valido.");
      return;
    }
    onSave({ id: form.id || `d${Date.now()}`, name, category, price });
    setForm(blankDishForm());
    setMessage(isEditing ? "Plato actualizado." : "Plato creado.");
  };

  const editDish = (dish: RestaurantDish) => {
    setForm({ id: dish.id, name: dish.name, category: dish.category, price: String(dish.price) });
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeDish = (dish: RestaurantDish) => {
    const ok = window.confirm(`Eliminar ${dish.name} del restaurante?`);
    if (!ok) return;
    onDelete(dish.id);
    if (form.id === dish.id) setForm(blankDishForm());
    setMessage("Plato eliminado.");
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
          Restaurante
        </h1>
        <p className="text-slate-500 text-sm">Administra platos, catalogos y precios usados en Gestion de Pedidos.</p>
      </div>

      <section className="mb-5 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="flex items-center gap-2 mb-4">
          <Utensils className="w-4 h-4 text-orange-400" />
          <h2 className="text-sm font-semibold text-white">{isEditing ? "Actualizar plato" : "Crear plato"}</h2>
        </div>
        <div className="grid md:grid-cols-[1fr_1fr_160px_auto] gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Plato</span>
            <input value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Catalogo</span>
            <input list="dish-categories" value={form.category} onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
            <datalist id="dish-categories">
              {categories.map((category) => <option key={category} value={category} />)}
            </datalist>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Precio</span>
            <input type="number" value={form.price} onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <button onClick={submit} className="self-end inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600">
            <Save className="w-4 h-4" />
            {isEditing ? "Guardar" : "Crear"}
          </button>
        </div>
        {message && <div className="mt-3 rounded-lg border border-orange-500/20 bg-orange-500/10 px-3 py-2 text-sm text-orange-200">{message}</div>}
      </section>

      <div className="mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar plato o catalogo" className="w-full bg-[#161b22] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-orange-500" />
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        {filtered.map((dish) => (
          <div key={dish.id} className="rounded-xl border border-white/[0.07] bg-[#161b22] p-4">
            <div className="flex items-start gap-3">
              <div className="flex-1">
                <p className="font-semibold text-white">{dish.name}</p>
                <p className="text-xs text-slate-500">{dish.category}</p>
              </div>
              <span className="font-mono text-sm text-green-400">{fmt(dish.price)}</span>
              <button onClick={() => editDish(dish)} className="p-2 rounded-lg border border-blue-500/30 text-blue-300 hover:bg-blue-500/10" title="Actualizar">
                <Pencil className="w-4 h-4" />
              </button>
              <button onClick={() => removeDish(dish)} className="p-2 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10" title="Eliminar">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AssignRouteView({ users, orders, onAssign }: {
  users: UserAccount[];
  orders: Order[];
  onAssign: (workerId: string, route: string, orderIds: string[]) => void;
}) {
  const workers = users.filter((user) => user.role === "trabajador" && user.permissions.includes("mi_ruta"));
  const [workerId, setWorkerId] = useState(workers[0]?.id ?? "");
  const [route, setRoute] = useState(workers[0]?.route && ROUTE_OPTIONS.includes(workers[0].route) ? workers[0].route : ROUTE_OPTIONS[0]);
  const [selected, setSelected] = useState<string[]>([]);
  const [filterWorker, setFilterWorker] = useState("all");
  const [filterRoute, setFilterRoute] = useState("all");
  const worker = workers.find((item) => item.id === workerId);
  const filteredOrders = orders.filter((order) => {
    if (filterWorker !== "all" && order.assignedTo !== filterWorker) return false;
    if (filterRoute !== "all" && order.route !== filterRoute) return false;
    return true;
  });
  const assignmentSummary = workers.map((item) => {
    const workerOrders = orders.filter((order) => order.assignedTo === item.id);
    const products = workerOrders.reduce<Record<string, number>>((acc, order) => {
      order.items.forEach((food) => {
        acc[food.name] = (acc[food.name] ?? 0) + food.quantity;
      });
      return acc;
    }, {});
    return { worker: item, orders: workerOrders, products };
  });

  const toggleOrder = (orderId: string) => {
    setSelected((prev) => prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]);
  };

  const submit = () => {
    if (!workerId || !route.trim() || selected.length === 0) return;
    onAssign(workerId, route.trim(), selected);
    setSelected([]);
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
          Asignar recorrido
        </h1>
        <p className="text-slate-500 text-sm">Elige trabajador, ruta y pedidos que debe entregar.</p>
      </div>

      <section className="mb-5 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="grid md:grid-cols-[1fr_1fr_auto] gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Trabajador</span>
            <select
              value={workerId}
              onChange={(e) => {
                const next = workers.find((item) => item.id === e.target.value);
                setWorkerId(e.target.value);
                setRoute(next?.route && ROUTE_OPTIONS.includes(next.route) ? next.route : ROUTE_OPTIONS[0]);
              }}
              className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
            >
              {workers.map((item) => (
                <option key={item.id} value={item.id} className="bg-[#161b22]">{item.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Ruta asignada</span>
            <select value={route} onChange={(e) => setRoute(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              {ROUTE_OPTIONS.map((item) => (
                <option key={item} value={item} className="bg-[#161b22]">{item}</option>
              ))}
            </select>
          </label>
          <button onClick={submit} disabled={!workerId || !route.trim() || selected.length === 0} className="self-end rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40">
            Asignar
          </button>
        </div>
        {worker && (
          <p className="mt-3 text-xs text-slate-500">Seleccionado: {worker.name} | pedidos marcados: {selected.length}</p>
        )}
      </section>

      <section className="mb-5 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="grid md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Filtrar por trabajador</span>
            <select value={filterWorker} onChange={(e) => setFilterWorker(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              <option value="all" className="bg-[#161b22]">Todos</option>
              {workers.map((item) => (
                <option key={item.id} value={item.id} className="bg-[#161b22]">{item.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Filtrar por recorrido</span>
            <select value={filterRoute} onChange={(e) => setFilterRoute(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
              <option value="all" className="bg-[#161b22]">Todos</option>
              {ROUTE_OPTIONS.map((item) => (
                <option key={item} value={item} className="bg-[#161b22]">{item}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="mb-5 grid lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/[0.07] bg-[#161b22] p-4">
          <h2 className="text-sm font-semibold text-white mb-3">Repartidores</h2>
          <div className="space-y-2">
            {assignmentSummary.map(({ worker: item, orders: workerOrders, products }) => (
              <details key={item.id} className="rounded-lg border border-white/[0.07] bg-black/10 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-white">
                  {item.name} <span className="text-xs text-slate-500 font-normal">({workerOrders.length} pedidos)</span>
                </summary>
                <p className="mt-2 text-xs text-slate-500">{item.route ?? "Sin recorrido asignado"}</p>
                <div className="mt-3 space-y-1">
                  {Object.keys(products).length > 0 ? Object.entries(products).map(([name, qty]) => (
                    <div key={name} className="flex justify-between text-xs">
                      <span className="text-slate-300">{name}</span>
                      <span className="font-mono text-orange-300">{qty}</span>
                    </div>
                  )) : <p className="text-xs text-slate-600">Sin productos asignados.</p>}
                </div>
              </details>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#161b22] p-4">
          <h2 className="text-sm font-semibold text-white mb-3">Pedidos que correspondan</h2>
          <div className="space-y-2">
            {filteredOrders.map((order) => {
              const checked = selected.includes(order.id);
              const assigned = users.find((user) => user.id === order.assignedTo);
              return (
                <details key={order.id} className={`rounded-lg border p-3 ${checked ? "border-orange-500 bg-orange-500/10" : "border-white/[0.07] bg-black/10"}`}>
                  <summary className="cursor-pointer text-sm font-semibold text-white">
                    <input type="checkbox" checked={checked} onChange={(e) => { e.stopPropagation(); toggleOrder(order.id); }} className="mr-2 accent-orange-500" />
                    #{order.id} - {order.clientName}
                  </summary>
                  <div className="mt-3 text-xs text-slate-500 space-y-1">
                    <p>{order.clientAddress}{order.clientPhone ? ` | ${order.clientPhone}` : ""}</p>
                    <p>Ruta: {order.route || "Sin ruta"} | Asignado a: {assigned?.name ?? "Sin trabajador"}</p>
                    <p>Total: <span className="font-mono text-slate-300">{fmt(order.totalAmount)}</span></p>
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      </section>

      <section className="hidden mb-5 grid lg:grid-cols-2 gap-3">
        {assignmentSummary.map(({ worker: item, orders: workerOrders, products }) => (
          <div key={item.id} className="rounded-xl border border-white/[0.07] bg-[#161b22] p-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <p className="font-semibold text-white">{item.name}</p>
                <p className="text-xs text-slate-500">{item.route ?? "Sin recorrido"} | {workerOrders.length} pedidos</p>
              </div>
              <Truck className="w-4 h-4 text-orange-400" />
            </div>
            {Object.keys(products).length > 0 ? (
              <div className="space-y-1">
                {Object.entries(products).map(([name, qty]) => (
                  <div key={name} className="flex justify-between text-xs">
                    <span className="text-slate-300">{name}</span>
                    <span className="font-mono text-orange-300">{qty}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-600">Sin productos asignados.</p>
            )}
          </div>
        ))}
      </section>

      <div className="hidden grid lg:grid-cols-2 gap-3">
        {filteredOrders.map((order) => {
          const checked = selected.includes(order.id);
          const assigned = users.find((user) => user.id === order.assignedTo);
          return (
            <label key={order.id} className={`block rounded-xl border p-4 cursor-pointer ${checked ? "border-orange-500 bg-orange-500/10" : "border-white/[0.07] bg-[#161b22]"}`}>
              <div className="flex items-start gap-3">
                <input type="checkbox" checked={checked} onChange={() => toggleOrder(order.id)} className="mt-1 accent-orange-500" />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-600">#{order.id}</span>
                    <PayBadge status={order.paymentStatus} isDebtor={hasPendingBalance(order)} />
                    <span className="text-xs text-slate-500">{order.route || "Sin ruta"}</span>
                  </div>
                  <p className="mt-1 font-semibold text-white">{order.clientName}</p>
                  <p className="text-xs text-slate-500">{order.clientAddress}{order.clientPhone ? ` | ${order.clientPhone}` : ""}</p>
                  <p className="mt-2 text-xs text-slate-600">Asignado a: {assigned?.name ?? "Sin trabajador"}</p>
                </div>
                <span className="font-mono text-sm text-slate-300">{fmt(order.totalAmount)}</span>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function PettyCashView({ user, users, loans, onCreate, onPay }: {
  user: UserAccount;
  users: UserAccount[];
  loans: PettyCashLoan[];
  onCreate: (loan: Omit<PettyCashLoan, "id" | "createdAt" | "payments">) => void;
  onPay: (loanId: string, amount: number) => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [workerId, setWorkerId] = useState(user.role === "trabajador" ? user.id : "");
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, string>>({});
  const canSeeAll = user.role === "admin" || user.role === "contable";
  const workers = users.filter((item) => item.role === "trabajador" && item.permissions.includes("caja_chica"));
  const visibleLoans = canSeeAll ? loans : loans.filter((loan) => loan.workerId === user.id);
  const selectedWorker = workers.find((item) => item.id === (canSeeAll ? workerId : user.id)) ?? user;
  const totalDebt = visibleLoans.reduce((sum, loan) => sum + Math.max(loan.amount - loan.amountPaid, 0), 0);

  const submit = () => {
    const loanAmount = Number(amount);
    if ((canSeeAll && !workerId) || !selectedWorker || loanAmount <= 0 || !reason.trim()) return;
    onCreate({
      workerId: selectedWorker.id,
      workerName: selectedWorker.name,
      amount: loanAmount,
      amountPaid: 0,
      reason: reason.trim(),
    });
    setAmount("");
    setReason("");
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
          Prestamos Caja Chica
        </h1>
        <p className="text-slate-500 text-sm">{canSeeAll ? "Vista general de prestamos y abonos por trabajador." : "Registra prestamos pequenos y abonos para saldar tu cuenta."}</p>
      </div>

      <section className="mb-5 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="grid md:grid-cols-[1fr_1fr_auto] gap-3">
          {canSeeAll && (
            <label className="block">
              <span className="text-xs text-slate-500">Trabajador</span>
              <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
                <option value="" className="bg-[#161b22]">Seleccionar</option>
                {workers.map((item) => (
                  <option key={item.id} value={item.id} className="bg-[#161b22]">{item.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="text-xs text-slate-500">Monto</span>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
          <button onClick={submit} className="self-end rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600">
            Registrar
          </button>
          <label className="block md:col-span-full">
            <span className="text-xs text-slate-500">Motivo</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
          </label>
        </div>
      </section>

      <div className="mb-4 rounded-xl border border-white/[0.07] bg-[#161b22] p-4 flex items-center justify-between">
        <span className="text-sm text-slate-400">Saldo pendiente</span>
        <span className="font-mono text-lg font-bold text-red-400">{fmt(totalDebt)}</span>
      </div>

      <div className="space-y-3">
        {visibleLoans.map((loan) => {
          const debt = Math.max(loan.amount - loan.amountPaid, 0);
          const draft = paymentDrafts[loan.id] ?? "";
          return (
            <div key={loan.id} className="rounded-xl border border-white/[0.07] bg-[#161b22] p-4">
              <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-white">{loan.workerName}</p>
                    <span className={`text-xs px-2 py-0.5 rounded border font-mono ${debt === 0 ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"}`}>
                      {debt === 0 ? "Al dia" : "Pendiente"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{loan.reason}</p>
                  <p className="text-xs text-slate-600 font-mono mt-1">Inicio: {loan.createdAt}</p>
                </div>
                <div className="grid grid-cols-3 gap-3 text-right">
                  <div><p className="text-xs text-slate-600">Prestamo</p><p className="font-mono text-slate-200">{fmt(loan.amount)}</p></div>
                  <div><p className="text-xs text-slate-600">Abonado</p><p className="font-mono text-green-400">{fmt(loan.amountPaid)}</p></div>
                  <div><p className="text-xs text-slate-600">Saldo</p><p className="font-mono text-red-400">{fmt(debt)}</p></div>
                </div>
              </div>
              {debt > 0 && (
                <div className="mt-3 flex gap-2">
                  <input type="number" value={draft} onChange={(e) => setPaymentDrafts((prev) => ({ ...prev, [loan.id]: e.target.value }))} placeholder="Abono" className="flex-1 bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
                  <button
                    onClick={() => {
                      const payment = Math.min(Number(draft), debt);
                      if (payment > 0) {
                        onPay(loan.id, payment);
                        setPaymentDrafts((prev) => ({ ...prev, [loan.id]: "" }));
                      }
                    }}
                    className="rounded-lg border border-orange-500/30 px-4 py-2 text-sm font-semibold text-orange-400 hover:bg-orange-500/10"
                  >
                    Abonar
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {visibleLoans.length === 0 && (
          <div className="text-center py-16 text-slate-600">
            <WalletCards className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p>Sin prestamos registrados.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dining / Comedor View ─────────────────────────────────────
function DiningView({ orders }: { orders: Order[] }) {
  const [activeTab, setActiveTab] = useState<"resumen" | "observaciones">("resumen");
  const [expandedDetail, setExpandedDetail] = useState(false);
  const totals: Record<string, { qty: number; price: number }> = {};
  orders.forEach((order) =>
    order.items.forEach((item) => {
      if (!totals[item.name]) totals[item.name] = { qty: 0, price: item.price };
      totals[item.name].qty += item.quantity;
    })
  );
  const items = Object.entries(totals).sort((a, b) => b[1].qty - a[1].qty);
  const maxQty = Math.max(...items.map(([, v]) => v.qty), 1);
  const grandTotal = items.reduce((s, [, v]) => s + v.qty, 0);
  const observationOrders = orders.filter((order) => order.observations.trim().length > 0);

  const ordersDetail = (
    <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-white text-sm">Detalle general de pedidos</h3>
          <p className="text-xs text-slate-500">{orders.length} pedidos activos para comedor</p>
        </div>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {orders.map((order) => (
          <div key={order.id} className="p-4">
            <div className="flex flex-col lg:flex-row lg:items-start gap-3">
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-600">#{order.id}</span>
                  <span className="text-xs text-slate-500">{order.route || "Sin recorrido"}</span>
                </div>
                <p className="mt-1 font-semibold text-white">{order.clientName}</p>
                <p className="text-xs text-slate-500">{order.clientAddress}{order.clientPhone ? ` | ${order.clientPhone}` : ""}</p>
              </div>
              <div className="min-w-[260px] rounded-lg bg-black/20 p-3 space-y-1">
                {order.items.map((item, index) => (
                  <div key={`${order.id}-${item.name}-${index}`} className="flex justify-between text-xs">
                    <span className="text-slate-300">{item.name}</span>
                    <span className="font-mono text-orange-200/70">{item.quantity} x {fmt(item.price)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
          Vista Comedor
        </h1>
        <p className="text-slate-500 text-sm">{grandTotal} porciones totales de {orders.length} pedidos</p>
      </div>

      <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl px-4 py-3 mb-5 flex items-start gap-3">
        <ChefHat className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
        <p className="text-sm text-orange-200/70">
          Las cantidades aqui son <strong className="text-orange-300">totales agrupados</strong>. Los cambios hechos desde Gestion de Pedidos se reflejan en este resumen al instante.
        </p>
      </div>

      <div className="grid lg:grid-cols-[240px_1fr] gap-5">
        <aside className="bg-[#161b22] border border-white/[0.07] rounded-xl p-3 h-fit">
          <button onClick={() => setActiveTab("resumen")} className={`w-full text-left rounded-lg px-3 py-2 text-sm font-semibold ${activeTab === "resumen" ? "bg-orange-500 text-white" : "text-slate-400 hover:bg-white/5"}`}>
            Resumen de platos
          </button>
          <button onClick={() => setActiveTab("observaciones")} className={`mt-1 w-full text-left rounded-lg px-3 py-2 text-sm font-semibold ${activeTab === "observaciones" ? "bg-orange-500 text-white" : "text-slate-400 hover:bg-white/5"}`}>
            Observaciones ({observationOrders.length})
          </button>
        </aside>

        {activeTab === "resumen" ? (
          <div className={`${expandedDetail ? "fixed inset-0 z-[70] bg-[#0d1117] p-6 overflow-auto space-y-5" : "space-y-5"}`}>
          <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-white/[0.07] flex items-center gap-3">
              <div className="grid grid-cols-3 flex-1">
                <span className="text-xs font-mono text-slate-500 uppercase tracking-wide">Plato</span>
                <span className="text-xs font-mono text-slate-500 uppercase tracking-wide text-center">Demanda</span>
                <span className="text-xs font-mono text-slate-500 uppercase tracking-wide text-right">Porciones</span>
              </div>
              <button
                onClick={() => setExpandedDetail((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-lg border border-orange-500/30 px-3 py-2 text-xs font-semibold text-orange-300 hover:bg-orange-500/10"
              >
                {expandedDetail ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                {expandedDetail ? "Minimizar" : "Expandir"}
              </button>
            </div>
            <div className="divide-y divide-white/[0.04]">
              {items.map(([name, data]) => (
                <div key={name} className="grid grid-cols-3 items-center px-5 py-4 hover:bg-white/[0.02] transition-colors">
                  <div>
                    <p className="font-medium text-white text-sm">{name}</p>
                    <p className="text-xs text-slate-600 font-mono">{fmt(data.price)} c/u</p>
                  </div>
                  <div className="px-4">
                    <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${(data.qty / maxQty) * 100}%` }} />
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-black text-orange-400" style={{ fontSize: "1.8rem", fontFamily: "'Barlow Condensed', sans-serif" }}>
                      {data.qty}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 px-5 py-3 border-t border-white/[0.07] bg-white/[0.02]">
              <span className="text-sm font-semibold text-white">TOTAL GENERAL</span>
              <span />
              <span className="font-mono font-black text-white text-right" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.4rem" }}>{grandTotal}</span>
            </div>
          </div>
          {!expandedDetail && ordersDetail}
          </div>
        ) : (
          <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-yellow-400" />
              <h2 className="text-sm font-semibold text-white">Observaciones de pedidos</h2>
            </div>
            <span className="text-xs font-mono text-yellow-300">{observationOrders.length} avisos</span>
          </div>
          <div className="grid lg:grid-cols-2 gap-3">
            {observationOrders.map((order) => (
              <div key={order.id} className="bg-yellow-500/[0.06] border border-yellow-500/20 rounded-xl p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <p className="font-semibold text-white">{order.clientName}</p>
                    <p className="text-xs text-yellow-200/60 flex items-center gap-1 mt-1">
                      <MapPin className="w-3 h-3" />
                      {order.clientAddress}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-yellow-300">#{order.id}</span>
                </div>
                <div className="bg-black/20 rounded-lg p-3 mb-3 space-y-1">
                  {order.items.map((item, i) => (
                    <div key={i} className="flex justify-between text-xs">
                      <span className="text-slate-300">{item.name}</span>
                      <span className="font-mono text-yellow-200/70">{item.quantity} x {fmt(item.price)}</span>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-yellow-100">{order.observations}</p>
              </div>
            ))}
            {observationOrders.length === 0 && (
              <div className="rounded-xl border border-white/[0.07] bg-[#161b22] p-8 text-center text-slate-600 lg:col-span-2">
                Sin observaciones registradas.
              </div>
            )}
          </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ── Accounting View ───────────────────────────────────────────
function AccountingView({ orders, loans, onApplyAbono }: {
  orders: Order[];
  loans: PettyCashLoan[];
  onApplyAbono: (orderId: string, amount: number) => void;
}) {
  const [accountingSearch, setAccountingSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [inlinePayment, setInlinePayment] = useState<Record<string, string>>({});

  const filteredOrders = orders.filter((order) => {
    const query = accountingSearch.trim().toLowerCase();
    if (!query) return true;
    return [order.id, order.clientName, order.clientAddress, order.route, order.paymentStatus]
      .some((field) => field.toLowerCase().includes(query));
  });

  const ledgers = buildDailyLedgers(filteredOrders);
  const selectedLedger = ledgers.find((ledger) => ledger.date === selectedDate) ?? ledgers[0];

  const totalRevenue = filteredOrders.reduce((s, o) => s + o.amountPaid, 0);
  const totalProjected = filteredOrders.reduce((s, o) => s + o.totalAmount, 0);
  const pendingDebt = totalProjected - totalRevenue;
  const debtors = filteredOrders.filter(hasPendingBalance);
  const pettyCashDebt = loans.reduce((sum, loan) => sum + Math.max(loan.amount - loan.amountPaid, 0), 0);
  const pettyCashByWorker = loans.reduce<Record<string, number>>((summary, loan) => {
    const debt = Math.max(loan.amount - loan.amountPaid, 0);
    if (debt > 0) summary[loan.workerName] = (summary[loan.workerName] ?? 0) + debt;
    return summary;
  }, {});
  const paidCount = filteredOrders.filter((order) => order.paymentStatus === "paid").length;
  const partialCount = filteredOrders.filter((order) => order.paymentStatus === "partial").length;
  const unpaidCount = filteredOrders.filter((order) => order.paymentStatus === "unpaid").length;
  const totalStatusCount = Math.max(filteredOrders.length, 1);
  const paidDeg = (paidCount / totalStatusCount) * 360;
  const partialDeg = (partialCount / totalStatusCount) * 360;

  const foodSummary: Record<string, { qty: number; projected: number; collected: number }> = {};
  filteredOrders.forEach((order) => {
    const ratio = order.totalAmount > 0 ? order.amountPaid / order.totalAmount : 0;
    order.items.forEach((item) => {
      if (!foodSummary[item.name]) foodSummary[item.name] = { qty: 0, projected: 0, collected: 0 };
      foodSummary[item.name].qty += item.quantity;
      foodSummary[item.name].projected += item.quantity * item.price;
      foodSummary[item.name].collected += item.quantity * item.price * ratio;
    });
  });

  const today = new Date().toLocaleDateString("es-CR", { day: "2-digit", month: "long", year: "numeric" });

  const downloadInvoicePdf = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) {
      alert("Pedido no encontrado.");
      return;
    }

    try {
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage([595, 842]);
      const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const drawLine = (y: number) => {
        page.drawLine({ start: { x: 70, y }, end: { x: 525, y }, thickness: 1, color: rgb(0.1, 0.1, 0.1) });
      };

      let y = 790;
      page.drawText("DeliveryJOSE", { x: 70, y, size: 18, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      y -= 24;
      page.drawText("Factura", { x: 70, y, size: 14, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      page.drawText(`Pedido: ${order.id}`, { x: 420, y, size: 10, font: helveticaFont });
      y -= 18;
      page.drawText(`Cliente: ${order.clientName}`, { x: 70, y, size: 10, font: helveticaFont });
      page.drawText(`Fecha: ${today}`, { x: 420, y, size: 10, font: helveticaFont });
      y -= 14;
      page.drawText(`Dirección: ${order.clientAddress}`, { x: 70, y, size: 10, font: helveticaFont });
      y -= 14;
      page.drawText(`Ruta: ${order.route || "N/A"}`, { x: 70, y, size: 10, font: helveticaFont });
      y -= 14;
      page.drawText(`Estado de pago: ${order.paymentStatus === "paid" ? "Pagado" : order.paymentStatus === "partial" ? "Parcial" : "Pendiente"}`, {
        x: 70,
        y,
        size: 10,
        font: helveticaFont,
      });

      y -= 22;
      drawLine(y);
      y -= 16;
      page.drawText("Descripción", { x: 70, y, size: 10, font: boldFont });
      page.drawText("Cant.", { x: 330, y, size: 10, font: boldFont });
      page.drawText("Precio", { x: 380, y, size: 10, font: boldFont });
      page.drawText("Total", { x: 470, y, size: 10, font: boldFont });
      y -= 16;
      drawLine(y);
      y -= 14;

      let subtotal = 0;
      order.items.forEach((item) => {
        page.drawText(item.name, { x: 70, y, size: 10, font: helveticaFont });
        page.drawText(String(item.quantity), { x: 330, y, size: 10, font: helveticaFont });
        page.drawText(`${item.price.toFixed(2)}`, { x: 380, y, size: 10, font: helveticaFont });
        const total = item.price * item.quantity;
        page.drawText(`${total.toFixed(2)}`, { x: 470, y, size: 10, font: helveticaFont });
        subtotal += total;
        y -= 16;
      });

      if (order.items.length === 0) {
        page.drawText(order.clientName, { x: 70, y, size: 10, font: helveticaFont });
        page.drawText(`${order.totalAmount.toFixed(2)}`, { x: 470, y, size: 10, font: helveticaFont });
        subtotal = order.totalAmount;
        y -= 16;
      }

      y -= 8;
      drawLine(y);
      y -= 20;
      page.drawText(`Subtotal: ${subtotal.toFixed(2)}`, { x: 400, y, size: 11, font: boldFont });
      y -= 16;
      const iva = 0; // no hay información de IVA en el mock de frontend
      page.drawText(`IVA: ${iva.toFixed(2)}`, { x: 400, y, size: 11, font: boldFont });
      y -= 16;
      page.drawText(`Total: ${order.totalAmount.toFixed(2)}`, { x: 400, y, size: 12, font: boldFont });

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `factura-${order.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      alert("No se pudo generar la factura. Intenta de nuevo.");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            Gestión Contable
          </h1>
          <p className="text-slate-500 text-sm">Reporte del día — {today}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-[#161b22] border border-white/10 rounded-xl px-3 py-2">
            <CalendarDays className="w-4 h-4 text-slate-500" />
            <select
              value={selectedLedger?.date ?? ""}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-sm text-white focus:outline-none"
            >
              {ledgers.map((ledger) => (
                <option key={ledger.date} value={ledger.date} className="bg-[#161b22]">
                  Corte {ledger.date}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => selectedLedger && exportLedgerPdf(selectedLedger)}
            disabled={!selectedLedger}
            className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-xl disabled:opacity-40 transition-colors"
          >
            <FileText className="w-4 h-4" />
            PDF
          </button>
          <button
            onClick={() => selectedLedger && exportLedgerExcel(selectedLedger)}
            disabled={!selectedLedger}
            className="flex items-center gap-2 px-4 py-2.5 border border-green-500/30 text-green-400 text-sm font-semibold rounded-xl hover:bg-green-500/10 disabled:opacity-40 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel
          </button>
          <button
            onClick={() => selectedLedger && exportLedgerJson(selectedLedger)}
            disabled={!selectedLedger}
            className="flex items-center gap-2 px-4 py-2.5 border border-blue-500/30 text-blue-300 text-sm font-semibold rounded-xl hover:bg-blue-500/10 disabled:opacity-40 transition-colors"
          >
            <FileText className="w-4 h-4" />
            JSON
          </button>
        </div>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-[1.5fr_1fr]">
        <div className="flex items-center gap-3 bg-[#0f1720] border border-white/[0.07] rounded-xl px-4 py-3">
          <label className="text-xs text-slate-500 font-medium">Buscar pedidos</label>
          <input
            value={accountingSearch}
            onChange={(e) => setAccountingSearch(e.target.value)}
            placeholder="Cliente, ruta, pedido o estado"
            className="w-full bg-transparent border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Proyectado total", value: fmt(totalProjected), sub: "si todos pagaran", color: "text-slate-300" },
          { label: "Recaudado hoy", value: fmt(totalRevenue), sub: `${totalProjected > 0 ? ((totalRevenue / totalProjected) * 100).toFixed(0) : 0}% del proyectado`, color: "text-green-400" },
          { label: "Deuda pendiente", value: fmt(pendingDebt), sub: `${debtors.length} clientes`, color: "text-red-400" },
          { label: "Pedidos totales", value: String(filteredOrders.length), sub: `${filteredOrders.filter((o) => o.paymentStatus === "paid").length} pagados`, color: "text-blue-400" },
        ].map((c) => (
          <div key={c.label} className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
            <p className="text-xs text-slate-500 mb-2 font-mono uppercase">{c.label}</p>
            <p className={`font-mono font-black ${c.color}`} style={{ fontSize: "1.25rem" }}>{c.value}</p>
            <p className="text-xs text-slate-600 mt-1">{c.sub}</p>
          </div>
        ))}
      </div>

      {selectedLedger && (
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden mb-6">
          <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-green-400" />
              <h3 className="font-semibold text-white text-sm">Corte diario {selectedLedger.date}</h3>
            </div>
            <span className="text-xs font-mono text-slate-500">{selectedLedger.orders.length} ventas</span>
          </div>
          <div className="divide-y divide-white/[0.04]">
            {selectedLedger.orders.map((order) => {
              const debt = order.totalAmount - order.amountPaid;
              const draft = inlinePayment[order.id] ?? "";
              return (
                <div key={order.id} className="p-4">
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="flex-1 text-left">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-xs text-slate-600">#{order.id}</span>
                        <PayBadge status={order.paymentStatus} isDebtor={hasPendingBalance(order)} />
                      </div>
                      <p className="font-medium text-white">{order.clientName}</p>
                      <p className="text-xs text-slate-500">{order.clientAddress}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-right min-w-[260px]">
                      <div>
                        <p className="text-xs text-slate-600">Total</p>
                        <p className="font-mono text-slate-200">{fmt(order.totalAmount)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-600">Abonado</p>
                        <p className="font-mono text-green-400">{fmt(order.amountPaid)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-600">Saldo</p>
                        <p className="font-mono text-red-400">{fmt(debt)}</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => downloadInvoicePdf(order.id)}
                      className="px-4 py-2 rounded-lg border border-slate-500/30 bg-slate-800 text-slate-100 text-sm font-semibold hover:bg-slate-700 transition-colors"
                    >
                      <FileText className="w-4 h-4 inline-block mr-2" />
                      Descargar factura PDF
                    </button>
                  </div>
                  {debt > 0 && (
                    <div className="mt-3 flex flex-col sm:flex-row gap-2">
                      <input
                        type="number"
                        value={draft}
                        onChange={(e) => setInlinePayment((prev) => ({ ...prev, [order.id]: e.target.value }))}
                        max={debt}
                        min={1}
                        placeholder="Abono del cliente"
                        className="flex-1 bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-orange-500"
                      />
                      <button
                        onClick={() => {
                          const amount = Math.min(Number(draft), debt);
                          if (amount > 0) {
                            onApplyAbono(order.id, amount);
                            setInlinePayment((prev) => ({ ...prev, [order.id]: "" }));
                          }
                        }}
                        className="px-4 py-2 rounded-lg border border-orange-500/30 text-orange-400 text-sm font-semibold hover:bg-orange-500/10"
                      >
                        Actualizar abono
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-3 px-4 py-3 border-t border-white/[0.07] bg-white/[0.02] text-sm">
            <div>
              <p className="text-xs text-slate-600">Proyectado</p>
              <p className="font-mono text-slate-200">{fmt(selectedLedger.projected)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-600">Recaudado</p>
              <p className="font-mono text-green-400">{fmt(selectedLedger.collected)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-600">Pendiente</p>
              <p className="font-mono text-red-400">{fmt(selectedLedger.pending)}</p>
            </div>
          </div>
        </div>
      )}
      <div className="mb-6 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-white">Progreso de cobranza del día</p>
          <p className="text-sm font-mono text-slate-400">
            {totalProjected > 0 ? ((totalRevenue / totalProjected) * 100).toFixed(1) : 0}%
          </p>
        </div>
        <div className="h-3 bg-white/[0.06] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-orange-500 to-orange-400 rounded-full transition-all"
            style={{ width: `${totalProjected > 0 ? (totalRevenue / totalProjected) * 100 : 0}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-slate-600 mt-1.5 font-mono">
          <span>{fmt(0)}</span>
          <span>{fmt(totalProjected)}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
          <h3 className="font-semibold text-white text-sm mb-3">Estados de clientes</h3>
          <div className="flex items-center gap-4">
            <div
              className="w-28 h-28 rounded-full border border-white/10"
              style={{
                background: `conic-gradient(#22c55e 0deg ${paidDeg}deg, #f59e0b ${paidDeg}deg ${paidDeg + partialDeg}deg, #ef4444 ${paidDeg + partialDeg}deg 360deg)`,
              }}
            />
            <div className="space-y-2 text-sm">
              <p className="text-slate-300"><span className="inline-block w-2 h-2 bg-green-500 rounded-full mr-2" />Pagado: {paidCount}</p>
              <p className="text-slate-300"><span className="inline-block w-2 h-2 bg-yellow-500 rounded-full mr-2" />Abonado: {partialCount}</p>
              <p className="text-slate-300"><span className="inline-block w-2 h-2 bg-red-500 rounded-full mr-2" />No pagado: {unpaidCount}</p>
            </div>
          </div>
        </div>

        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-white text-sm">Deuda general de caja chica</h3>
            <span className="font-mono text-red-400 font-bold">{fmt(pettyCashDebt)}</span>
          </div>
          {Object.keys(pettyCashByWorker).length > 0 ? (
            <div className="grid sm:grid-cols-2 gap-2">
              {Object.entries(pettyCashByWorker).map(([workerName, debt]) => (
                <div key={workerName} className="rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2 flex justify-between text-sm">
                  <span className="text-slate-300">{workerName}</span>
                  <span className="font-mono text-red-300">{fmt(debt)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No hay deuda pendiente de caja chica.</p>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Food breakdown */}
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07]">
            <h3 className="font-semibold text-white text-sm">Desglose por Plato</h3>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/[0.04]">
                <th className="text-left px-4 py-2 text-xs font-mono text-slate-500 uppercase">Plato</th>
                <th className="text-right px-4 py-2 text-xs font-mono text-slate-500 uppercase">Cant.</th>
                <th className="text-right px-4 py-2 text-xs font-mono text-slate-500 uppercase">Proyect.</th>
                <th className="text-right px-4 py-2 text-xs font-mono text-slate-500 uppercase">Cobrado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {Object.entries(foodSummary).map(([name, data]) => (
                <tr key={name} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 text-sm text-white">{name}</td>
                  <td className="px-4 py-3 text-sm font-mono text-slate-400 text-right">{data.qty}</td>
                  <td className="px-4 py-3 text-sm font-mono text-slate-400 text-right">{fmt(data.projected)}</td>
                  <td className="px-4 py-3 text-sm font-mono text-green-400 text-right">{fmt(Math.round(data.collected))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/[0.07] bg-white/[0.03]">
                <td className="px-4 py-3 text-sm font-semibold text-white">Total</td>
                <td className="px-4 py-3 text-sm font-mono font-semibold text-white text-right">
                  {Object.values(foodSummary).reduce((s, v) => s + v.qty, 0)}
                </td>
                <td className="px-4 py-3 text-sm font-mono font-semibold text-slate-300 text-right">
                  {fmt(Object.values(foodSummary).reduce((s, v) => s + v.projected, 0))}
                </td>
                <td className="px-4 py-3 text-sm font-mono font-semibold text-green-400 text-right">
                  {fmt(Math.round(Object.values(foodSummary).reduce((s, v) => s + v.collected, 0)))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Debtors */}
        <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
            <h3 className="font-semibold text-white text-sm">Deudores y pagos parciales</h3>
            <span className="text-xs font-mono text-red-400">{debtors.length} pendientes</span>
          </div>
          {debtors.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2 opacity-60" />
              <p className="text-slate-500 text-sm">Sin deudores — ¡excelente día!</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-white/[0.04] max-h-72 overflow-auto">
                {debtors.map((order) => {
                  const debt = order.totalAmount - order.amountPaid;
                  const progress = (order.amountPaid / order.totalAmount) * 100;
                  return (
                    <div key={order.id} className="px-4 py-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <div>
                          <p className="text-sm font-medium text-white">{order.clientName}</p>
                          <p className="text-xs text-slate-500 font-mono">{order.route} | Inicio: {order.createdAt} | #{order.id}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-bold text-red-400 text-sm">{fmt(debt)}</p>
                          <p className="text-xs text-slate-600 font-mono">de {fmt(order.totalAmount)}</p>
                        </div>
                      </div>
                      <div className="h-1 bg-white/[0.06] rounded-full overflow-hidden">
                        <div className="h-full bg-orange-500 rounded-full" style={{ width: `${progress}%` }} />
                      </div>
                      <p className="text-xs text-slate-600 font-mono mt-1">Abonado: {fmt(order.amountPaid)}</p>
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-white/[0.07] px-4 py-3 bg-white/[0.02] flex justify-between">
                <span className="text-sm text-slate-400">Total por cobrar</span>
                <span className="font-mono font-bold text-red-400">{fmt(pendingDebt)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Orders overview table */}
      <div className="mt-4 bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.07]">
          <h3 className="font-semibold text-white text-sm">Detalle Completo de Pedidos</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.04]">
                {["#", "Cliente", "Ruta", "Total", "Pagado", "Deuda", "Estado"].map((h) => (
                  <th key={h} className="text-left px-4 py-2 text-xs font-mono text-slate-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredOrders.map((o) => (
                <tr key={o.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-slate-600 text-xs">{o.id}</td>
                  <td className="px-4 py-3 text-white font-medium">{o.clientName}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{o.route}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">{fmt(o.totalAmount)}</td>
                  <td className="px-4 py-3 font-mono text-green-400">{fmt(o.amountPaid)}</td>
                  <td className="px-4 py-3 font-mono text-red-400">{fmt(o.totalAmount - o.amountPaid)}</td>
                  <td className="px-4 py-3"><PayBadge status={o.paymentStatus} isDebtor={hasPendingBalance(o)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Payroll View ────────────────────────────────────────────
function PayrollView({ orders, deletedDates, onDelete }: {
  orders: Order[];
  deletedDates: string[];
  onDelete: (date: string) => void;
}) {
  const [payrollSearch, setPayrollSearch] = useState("");
  const [selectedPayrollDate, setSelectedPayrollDate] = useState("");

  const allLedgers = buildDailyLedgers(orders);
  const pendingAutomaticLedgers = allLedgers.filter((ledger) => !ledger.isAutomatic);
  const payrollLedgers = allLedgers.filter((ledger) => ledger.isAutomatic && !deletedDates.includes(ledger.date)).filter((ledger) => {
    const query = payrollSearch.trim().toLowerCase();
    if (!query) return true;
    return ledger.date.includes(query) || ledger.orders.some((order) =>
      [order.id, order.clientName, order.route, order.paymentStatus].some((field) => field.toLowerCase().includes(query))
    ) || ledger.productsSold.some((product) => product.name.toLowerCase().includes(query));
  });

  const selectedPayroll = payrollLedgers.find((ledger) => ledger.date === selectedPayrollDate) ?? payrollLedgers[0];
  const removePayroll = (date: string) => {
    const ok = window.confirm(`Eliminar la nomina del ${date}? Esta accion no elimina los pedidos originales.`);
    if (!ok) return;
    onDelete(date);
    if (selectedPayrollDate === date) setSelectedPayrollDate("");
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            Nóminas
          </h1>
          <p className="text-slate-500 text-sm">Se generan automáticamente cuando pasan 24 horas desde el último pedido de la jornada.</p>
        </div>
      </div>

      {pendingAutomaticLedgers.length > 0 && (
        <div className="mb-5 bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-3 text-sm text-blue-100/75">
          {pendingAutomaticLedgers.length} corte{pendingAutomaticLedgers.length === 1 ? "" : "s"} en espera de cumplir 24 horas.
        </div>
      )}

      <div className="mb-6 bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
        <div className="flex items-center gap-3 bg-[#0f1720] border border-white/[0.08] rounded-2xl px-4 py-3">
          <label className="text-xs text-slate-500 font-medium">Buscar nóminas</label>
          <input
            value={payrollSearch}
            onChange={(e) => setPayrollSearch(e.target.value)}
            placeholder="Fecha, cliente, ruta o estado"
            className="w-full bg-transparent border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[360px_1fr] mb-6">
        <aside className="space-y-3">
          {payrollLedgers.map((ledger) => (
            <button
              key={ledger.date}
              onClick={() => setSelectedPayrollDate(ledger.date)}
              className={`w-full rounded-3xl border p-4 text-left transition-colors ${selectedPayroll?.date === ledger.date ? "border-orange-500 bg-orange-500/10" : "border-white/[0.07] bg-[#0f1720] hover:border-white/20"}`}
            >
              <p className="text-xs text-slate-500 uppercase tracking-[0.2em] mb-2">Nómina {ledger.date}</p>
              <p className="text-white font-semibold text-lg">{ledger.orders.length} pedidos</p>
              <div className="mt-3 text-sm text-slate-400 space-y-1">
                <p>Ganancia bruta: {fmt(ledger.grossProfit)}</p>
                <p>Recaudado: {fmt(ledger.collected)}</p>
                <p>Pendiente: {fmt(ledger.pending)}</p>
                <p>Generada: {ledger.automaticAt}</p>
              </div>
            </button>
          ))}
        </aside>

        {selectedPayroll ? (
          <div className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
              <div>
                <h2 className="text-white font-semibold text-sm">Nómina {selectedPayroll.date}</h2>
                <p className="text-slate-500 text-xs">Generada automáticamente: {selectedPayroll.automaticAt}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-slate-500">{selectedPayroll.orders.length} pedidos</span>
                <button onClick={() => exportLedgerPdf(selectedPayroll)} className="rounded-lg border border-orange-500/30 px-3 py-1.5 text-xs font-semibold text-orange-300 hover:bg-orange-500/10">
                  PDF
                </button>
                <button onClick={() => exportLedgerExcel(selectedPayroll)} className="rounded-lg border border-green-500/30 px-3 py-1.5 text-xs font-semibold text-green-300 hover:bg-green-500/10">
                  Excel
                </button>
                <button onClick={() => exportLedgerJson(selectedPayroll)} className="rounded-lg border border-blue-500/30 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/10">
                  JSON
                </button>
                <button onClick={() => removePayroll(selectedPayroll.date)} className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/10">
                  Eliminar
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.04]">
                    { ["#", "Cliente", "Ruta", "Total", "Pagado", "Deuda", "Estado"].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-mono text-slate-500 uppercase">{h}</th>
                    )) }
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {selectedPayroll.orders.map((o) => (
                    <tr key={o.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono text-slate-600 text-xs">{o.id}</td>
                      <td className="px-4 py-3 text-white font-medium">{o.clientName}</td>
                      <td className="px-4 py-3 text-slate-400 text-xs">{o.route}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">{fmt(o.totalAmount)}</td>
                      <td className="px-4 py-3 font-mono text-green-400">{fmt(o.amountPaid)}</td>
                      <td className="px-4 py-3 font-mono text-red-400">{fmt(o.totalAmount - o.amountPaid)}</td>
                      <td className="px-4 py-3"><PayBadge status={o.paymentStatus} isDebtor={hasPendingBalance(o)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-white/[0.07] p-4">
              <div className="grid gap-3 md:grid-cols-4 mb-4">
                {[
                  { label: "Ganancia bruta", value: fmt(selectedPayroll.grossProfit), color: "text-orange-300" },
                  { label: "Recaudado", value: fmt(selectedPayroll.collected), color: "text-green-300" },
                  { label: "Pendiente", value: fmt(selectedPayroll.pending), color: "text-red-300" },
                  { label: "Productos", value: String(selectedPayroll.productsSold.reduce((sum, product) => sum + product.quantity, 0)), color: "text-blue-300" },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg bg-black/20 border border-white/[0.05] px-3 py-2">
                    <p className="text-xs text-slate-500">{item.label}</p>
                    <p className={`font-mono font-semibold ${item.color}`}>{item.value}</p>
                  </div>
                ))}
              </div>
              <h3 className="text-white font-semibold text-sm mb-3">Productos vendidos</h3>
              <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.04]">
                      {["Producto", "Cantidad", "Ganancia bruta"].map((h) => (
                        <th key={h} className="text-left px-4 py-3 text-xs font-mono text-slate-500 uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {selectedPayroll.productsSold.map((product) => (
                      <tr key={product.name} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-white font-medium">{product.name}</td>
                        <td className="px-4 py-3 font-mono text-blue-300">{product.quantity}</td>
                        <td className="px-4 py-3 font-mono text-orange-300">{fmt(product.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4 text-slate-500 text-sm">
            No hay nóminas automáticas que coincidan con la búsqueda.
          </div>
        )}
      </div>
    </div>
  );
}

// ── Notifications View ────────────────────────────────────────
interface WorkerFormState {
  id: string;
  name: string;
  username: string;
  password: string;
  role: WorkerRole;
  route: string;
  phone: string;
  email: string;
  documentId: string;
  permissions: PermissionKey[];
}

const blankWorkerForm = (): WorkerFormState => ({
  id: "",
  name: "",
  username: "",
  password: "",
  role: "trabajador",
  route: "",
  phone: "",
  email: "",
  documentId: "",
  permissions: defaultPermissionsForRole("trabajador"),
});

function WorkersAdminView({ users, onSave, onDelete }: {
  users: UserAccount[];
  onSave: (profile: UserAccount) => void;
  onDelete: (workerId: string) => void;
}) {
  const [form, setForm] = useState<WorkerFormState>(blankWorkerForm);
  const [message, setMessage] = useState("");
  const workers = users.filter((user) => user.role !== "admin");
  const isEditing = Boolean(form.id);

  const resetForm = () => {
    setForm(blankWorkerForm());
    setMessage("");
  };

  const editWorker = (worker: UserAccount) => {
    setForm({
      id: worker.id,
      name: worker.name,
      username: worker.username,
      password: worker.password,
      role: worker.role as WorkerRole,
      route: worker.route ?? "",
      phone: worker.phone ?? "",
      email: worker.email ?? "",
      documentId: worker.documentId ?? "",
      permissions: worker.permissions.filter((permission) => permission !== "workers"),
    });
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const setRole = (role: WorkerRole) => {
    setForm((prev) => ({
      ...prev,
      role,
      permissions: defaultPermissionsForRole(role).filter((permission) => permission !== "workers"),
      route: "",
    }));
  };

  const togglePermission = (permission: PermissionKey) => {
    setForm((prev) => {
      const hasIt = prev.permissions.includes(permission);
      return {
        ...prev,
        permissions: hasIt
          ? prev.permissions.filter((item) => item !== permission)
          : [...prev.permissions, permission],
      };
    });
  };

  const submit = () => {
    const name = form.name.trim();
    const username = form.username.trim();
    const password = form.password.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    const documentId = form.documentId.trim();
    if (!name || !username || !password || !phone || !email || !documentId) {
      setMessage("Nombre, usuario, contrasena, telefono, correo y cedula son obligatorios.");
      return;
    }
    if (name.split(/\s+/).length < 2) {
      setMessage("Ingresa nombre y apellido del trabajador.");
      return;
    }
    if (password.length < 6) {
      setMessage("La contrasena debe tener al menos 6 caracteres.");
      return;
    }
    if (users.some((user) => user.username === username && user.id !== form.id)) {
      setMessage("Ya existe un perfil con ese usuario.");
      return;
    }
    if (!isValidEcuadorCedula(documentId)) {
      setMessage("La cedula no es valida. Debe tener 10 digitos y digito verificador correcto.");
      return;
    }
    if (!isValidPhone(phone)) {
      setMessage("El telefono debe ser ecuatoriano, por ejemplo 0999999999 o +593999999999.");
      return;
    }
    if (!isValidEmail(email)) {
      setMessage("El correo electronico no tiene un formato valido.");
      return;
    }
    if (form.permissions.length === 0) {
      setMessage("Asigna al menos un permiso de informacion.");
      return;
    }

    onSave({
      id: form.id || `u${Date.now()}`,
      name,
      username,
      password,
      role: form.role,
      route: undefined,
      phone,
      email,
      documentId,
      permissions: Array.from(new Set(form.permissions)),
    });
    setMessage(isEditing ? "Perfil actualizado." : "Perfil creado.");
    setForm(blankWorkerForm());
  };

  const removeWorker = (worker: UserAccount) => {
    const ok = window.confirm(`Eliminar el perfil de ${worker.name}? Sus pagos, pedidos y notificaciones previas se conservaran como historial.`);
    if (!ok) return;
    onDelete(worker.id);
    if (form.id === worker.id) setForm(blankWorkerForm());
    setMessage("Perfil eliminado. El historial previo queda en pagos, pedidos y notificaciones.");
  };

  return (
    <div>
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            Perfiles trabajadores
          </h1>
          <p className="text-slate-500 text-sm">Crea, actualiza y revoca acceso sin borrar el historial operativo.</p>
        </div>
        <button
          onClick={resetForm}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/10 text-slate-300 hover:bg-white/5 text-sm font-semibold"
        >
          <UserPlus className="w-4 h-4" />
          Nuevo perfil
        </button>
      </div>

      <div className="grid xl:grid-cols-[420px_1fr] gap-5">
        <section className="bg-[#161b22] border border-white/[0.07] rounded-xl p-4">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-orange-400" />
            <h2 className="text-sm font-semibold text-white">{isEditing ? "Actualizar trabajador" : "Crear trabajador"}</h2>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-slate-500">Nombre completo</span>
              <input value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Usuario</span>
                <input value={form.username} onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
              </label>
              <label className="block">
                <span className="text-xs text-slate-500">Contrasena</span>
                <input value={form.password} onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
              </label>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Rol</span>
                <select value={form.role} onChange={(e) => setRole(e.target.value as WorkerRole)} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500">
                  {(["trabajador", "gestor_pedidos", "comedor", "contable"] as WorkerRole[]).map((role) => (
                    <option key={role} value={role} className="bg-[#161b22]">{roleLabel[role]}</option>
                  ))}
                </select>
              </label>
              <div className="rounded-lg border border-white/[0.07] bg-black/10 px-3 py-2 text-xs text-slate-500">
                El recorrido se asigna despues en Asignar recorrido.
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Telefono</span>
                <input inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: onlyDigits(e.target.value).slice(0, 10) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs text-slate-500">Correo</span>
                <input maxLength={100} value={form.email} onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value.slice(0, 100) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
              </label>
            </div>
            <label className="block">
                <span className="text-xs text-slate-500">Cedula</span>
              <input inputMode="numeric" maxLength={10} value={form.documentId} onChange={(e) => setForm((prev) => ({ ...prev, documentId: onlyDigits(e.target.value).slice(0, 10) }))} className="mt-1 w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500" />
            </label>
          </div>

          <div className="mt-5">
            <p className="text-xs text-slate-500 font-mono uppercase mb-2">Permisos de informacion</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {workerPermissionOptions.map((permission) => (
                <label key={permission} className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-black/10 px-3 py-2 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(permission)}
                    onChange={() => togglePermission(permission)}
                    className="accent-orange-500"
                  />
                  <span>{permissionLabel[permission]}</span>
                </label>
              ))}
            </div>
          </div>

          {message && (
            <div className="mt-4 rounded-lg border border-orange-500/20 bg-orange-500/10 px-3 py-2 text-sm text-orange-200">
              {message}
            </div>
          )}

          <div className="mt-5 flex gap-2">
            <button onClick={submit} className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600">
              <Save className="w-4 h-4" />
              {isEditing ? "Guardar cambios" : "Crear perfil"}
            </button>
            {isEditing && (
              <button onClick={resetForm} className="px-4 py-2.5 rounded-lg border border-white/10 text-sm text-slate-300 hover:bg-white/5">
                Cancelar
              </button>
            )}
          </div>
        </section>

        <section className="bg-[#161b22] border border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Trabajadores activos</h2>
              <p className="text-xs text-slate-500">{workers.length} perfiles con acceso al sistema</p>
            </div>
          </div>
          <div className="divide-y divide-white/[0.04]">
            {workers.map((worker) => (
              <div key={worker.id} className="p-4">
                <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <p className="font-semibold text-white">{worker.name}</p>
                      <span className={`text-xs px-2 py-0.5 rounded border font-mono ${roleColors[worker.role]}`}>{roleLabel[worker.role]}</span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono">@{worker.username}{worker.route ? ` - ${worker.route}` : ""}</p>
                    <p className="text-xs text-slate-600 mt-1">{[worker.phone, worker.email, worker.documentId].filter(Boolean).join(" | ") || "Sin datos adicionales"}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {worker.permissions.filter((permission) => permission !== "workers").map((permission) => (
                        <span key={permission} className="text-[11px] px-2 py-1 rounded border border-white/10 bg-white/[0.04] text-slate-400">
                          {permissionLabel[permission]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button title="Editar perfil" onClick={() => editWorker(worker)} className="p-2 rounded-lg border border-blue-500/30 text-blue-300 hover:bg-blue-500/10">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button title="Eliminar perfil" onClick={() => removeWorker(worker)} className="p-2 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {workers.length === 0 && (
              <div className="py-16 text-center text-slate-600">
                <UserPlus className="w-8 h-8 mx-auto mb-3 opacity-40" />
                <p>No hay trabajadores activos.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-5 text-red-200">
      <p className="font-semibold">Acceso no permitido</p>
      <p className="text-sm text-red-200/70 mt-1">Tu perfil no tiene permiso para ver esta informacion.</p>
    </div>
  );
}

function NotificationsView({ notifications, onMarkAllRead }: {
  notifications: Notification[];
  onMarkAllRead: () => void;
}) {
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white font-black" style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: "1.8rem" }}>
            Bandeja de Notificaciones
          </h1>
          <p className="text-slate-500 text-sm">{unread} sin leer · {notifications.length} total</p>
        </div>
        {unread > 0 && (
          <button onClick={onMarkAllRead} className="text-sm text-orange-400 hover:text-orange-300 transition-colors">
            Marcar todas como leídas
          </button>
        )}
      </div>

      <div className="space-y-2">
        {notifications.map((n) => (
          <NotifRow key={n.id} n={n} full />
        ))}
        {notifications.length === 0 && (
          <div className="text-center py-16 text-slate-600">
            <Bell className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p>Sin notificaciones aún</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Shared: Payment Badge ─────────────────────────────────────
function PayBadge({ status, isDebtor }: { status: Order["paymentStatus"]; isDebtor: boolean }) {
  if (status === "paid")
    return <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-400 border border-green-500/30 rounded font-mono">Pagado</span>;
  if (status === "partial")
    return <span className="text-xs px-2 py-0.5 bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 rounded font-mono">Pago parcial</span>;
  if (isDebtor)
    return <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 border border-red-500/30 rounded font-mono">Deudor</span>;
  return <span className="text-xs px-2 py-0.5 bg-white/10 text-slate-400 border border-white/10 rounded font-mono">Pendiente</span>;
}

// ── Shared: Notification Row ──────────────────────────────────
function NotifRow({ n, full }: { n: Notification; full?: boolean }) {
  const icon = n.type === "route_assignment"
    ? <Route className="w-4 h-4 text-blue-400" />
    : n.type === "petty_cash"
    ? <WalletCards className="w-4 h-4 text-orange-400" />
    : n.type === "order_change"
    ? <Package className="w-4 h-4 text-blue-400" />
    : n.type === "observation"
    ? <Bell className="w-4 h-4 text-yellow-400" />
    : n.type === "abono"
    ? <Clock className="w-4 h-4 text-yellow-400" />
    : <CheckCircle className="w-4 h-4 text-green-400" />;

  const iconBg = n.type === "route_assignment" || n.type === "order_change"
    ? "bg-blue-500/15"
    : n.type === "petty_cash"
    ? "bg-orange-500/15"
    : n.type === "abono" || n.type === "observation"
    ? "bg-yellow-500/15"
    : "bg-green-500/15";

  return (
    <div className={`flex items-start gap-3 p-4 rounded-xl border transition-colors ${n.read ? "border-white/[0.06] bg-[#161b22]" : "border-orange-500/20 bg-orange-500/[0.04]"}`}>
      <div className={`w-8 h-8 ${iconBg} rounded-full flex items-center justify-center shrink-0 mt-0.5`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-200">{n.description}</p>
        <div className="flex flex-wrap items-center gap-2 mt-1.5">
          <span className={`text-xs px-1.5 py-0.5 rounded border font-mono ${roleColors[n.workerRole]}`}>
            {roleLabel[n.workerRole]}
          </span>
          <span className="text-xs text-slate-500 font-medium">{n.workerName}</span>
          <span className="text-xs text-slate-600 font-mono">{n.timestamp}</span>
        </div>
      </div>
      {!n.read && <div className="w-2 h-2 bg-orange-500 rounded-full mt-2 shrink-0" />}
    </div>
  );
}
