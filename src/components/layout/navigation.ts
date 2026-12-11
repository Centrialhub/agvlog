import {
  Activity, Archive, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Banknote,
  Barcode, Bell, BookOpenCheck, Boxes, BriefcaseBusiness, Building2, Calculator,
  ChartColumn, ChartNoAxesCombined, CircleDollarSign, ClipboardCheck, ClipboardList,
  DatabaseZap, FileCheck2, FileInput, FileSearch, FileSpreadsheet, FileText,
  FolderClock, Gauge, History, LayoutDashboard, LifeBuoy, Map, MapPinned, MessageSquare, Navigation, Package,
  PackageCheck, PackageMinus, PackageOpen, Plug, Receipt, ReceiptText, Route,
  ScanLine, Settings, ShieldAlert, ShieldCheck, ShoppingCart, Sprout, Tags,
  Truck, Upload, UserCog, Users, Wallet, Warehouse, Waypoints, Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { IntegrationCapability } from '@/hooks/useTenantCapabilities';
import { matchesSearch } from '@/lib/listFilters';

export interface NavigationItem {
  label: string;
  href: string;
  icon: LucideIcon;
  keywords?: string;
  capability?: IntegrationCapability;
  roles?: string[];
}

export interface NavigationSection {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavigationItem[];
}

export const navigationSections: NavigationSection[] = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard, items: [
    { label: 'Centro de operações', href: '/', icon: LayoutDashboard },
    { label: 'Torre de controle', href: '/operations-control', icon: Gauge },
    { label: 'Painel da frota', href: '/dashboard', icon: ChartNoAxesCombined },
    { label: 'Painel operacional', href: '/operations', icon: Activity },
  ] },
  { id: 'operations', label: 'Planejamento e cargas', icon: PackageCheck, items: [
    { label: 'Coletas', href: '/pickup-orders', icon: PackageOpen },
    { label: 'Pedidos', href: '/orders', icon: ShoppingCart, roles: ['owner', 'admin'] },
    { label: 'Importação de documentos', href: '/ingestion', icon: Upload, keywords: 'NF XML arquivo' },
    { label: 'Cargas', href: '/loads', icon: PackageCheck },
    { label: 'Roteirização', href: '/route-planning', icon: Route },
    { label: 'Mover cargas', href: '/reallocation', icon: ArrowLeftRight },
    { label: 'Controle de cargas', href: '/load-control', icon: ClipboardList },
    { label: 'Custódia de cargas', href: '/trip-cargo-custody', icon: PackageCheck, keywords: 'viagem conferencia lacre avaria canhoto fisico' },
    { label: 'Ordens de transporte', href: '/ort-management', icon: FileInput, keywords: 'ORT' },
  ] },
  { id: 'tracking', label: 'Rastreamento', icon: MapPinned, items: [
    { label: 'Mapa da frota', href: '/fleet-map', icon: Map },
    { label: 'Monitoramento de motoristas', href: '/driver-monitoring', icon: Navigation },
    { label: 'Rastreabilidade de notas', href: '/traceability', icon: ScanLine, keywords: 'NF POD canhoto' },
    { label: 'Canhotos', href: '/delivery-receipts', icon: FileCheck2, keywords: 'POD comprovante entrega fornecedor papel' },
    { label: 'Rastreabilidade de produtos', href: '/product-traceability', icon: Barcode },
    { label: 'Histórico de produtos', href: '/product-history', icon: History },
    { label: 'Chat com motoristas', href: '/driver-chat', icon: MessageSquare, roles: ['owner', 'admin', 'operator'], keywords: 'mensagem conversa operacional motorista' },
    { label: 'Alertas', href: '/alerts', icon: Bell },
  ] },
  { id: 'occurrences', label: 'Ocorrências', icon: ShieldAlert, items: [
    { label: 'Ocorrências e reentregas', href: '/events', icon: Activity, keywords: 'eventos operacionais devolucao avaria solicitar reentrega' },
    { label: 'Falta de mercadoria', href: '/merchandise-shortages', icon: PackageMinus },
    { label: 'Devolução de paletes', href: '/pallet-returns', icon: Boxes },
  ] },
  { id: 'fiscal', label: 'Documentos fiscais', icon: FileText, items: [
    { label: 'Documentos e notas fiscais', href: '/fiscal-documents', icon: FileText, keywords: 'NF NF-e XML' },
    { label: 'Central CT-e', href: '/cte-hub', icon: FileSpreadsheet, capability: 'fiscal', keywords: 'faturamento emissão monitor' },
    { label: 'Consulta CT-e', href: '/cte-search', icon: FileSearch, capability: 'fiscal' },
    { label: 'NFS-e de serviços', href: '/nfse', icon: ReceiptText, capability: 'fiscal' },
    { label: 'MDF-e', href: '/mdfe', icon: FileCheck2, capability: 'fiscal', keywords: 'manifesto emissão encerramento DAMDFE' },
    { label: 'Auditoria ICMS', href: '/cte-consistency', icon: ShieldCheck, capability: 'fiscal' },
  ] },
  { id: 'finance', label: 'Financeiro', icon: Wallet, items: [
    { label: 'Painel financeiro', href: '/financial', icon: Wallet },
    { label: 'Previsão de caixa', href: '/financial/cash-forecast', icon: CircleDollarSign, keywords: 'previsto realizado recebimentos pagamentos fluxo saldo' },
    { label: 'Movimentações', href: '/financial/movements', icon: ArrowLeftRight },
    { label: 'Gastos conferidos', href: '/financial/recorded-expenses', icon: ArrowLeftRight },
    { label: 'Extratos importados', href: '/financial/statements', icon: ArrowLeftRight },
    { label: 'Auditoria financeira', href: '/financial/audit', icon: ShieldCheck },
    { label: 'Recebíveis fiscais', href: '/financial/fiscal-queue', icon: ShieldCheck },
    { label: 'Contas a receber', href: '/receivables', icon: ArrowDownToLine },
    { label: 'Contas a pagar', href: '/payables', icon: ArrowUpFromLine },
    { label: 'Folha de pagamento', href: '/payroll', icon: CircleDollarSign, keywords: 'salarios funcionarios adiantamentos' },
    { label: 'Faturas por cliente', href: '/client-invoices', icon: Receipt },
    { label: 'Arquivo de cobrança', href: '/billing-edi', icon: FileInput, keywords: 'DOCCOB EDI' },
    { label: 'Fechamentos', href: '/closing-reports', icon: BookOpenCheck },
    { label: 'Aprovação de despesas', href: '/expense-approval', icon: FileCheck2 },
    { label: 'Acerto de motoristas', href: '/driver-settlements', icon: Banknote },
    { label: 'Conciliação bancária', href: '/bank-reconciliation', icon: ArrowLeftRight },
    { label: 'Centros de custo', href: '/cost-centers', icon: Tags },
  ] },
  { id: 'fleet', label: 'Frota e pessoas', icon: Truck, items: [
    { label: 'Veículos', href: '/vehicles', icon: Truck },
    { label: 'Motoristas', href: '/drivers', icon: Users },
    { label: 'Funcionários', href: '/employees', icon: BriefcaseBusiness },
    { label: 'Ocorrências formais', href: '/incidents', icon: ShieldAlert, keywords: 'RH auditoria' },
    { label: 'Checklists', href: '/checklists', icon: ClipboardCheck },
    { label: 'Ordens de manutenção', href: '/maintenance-orders', icon: Wrench },
    { label: 'Ativos e patrimônio', href: '/asset-management', icon: Archive },
  ] },
  { id: 'registry', label: 'Cadastros e estoque', icon: Building2, items: [
    { label: 'Clientes e fornecedores', href: '/clients', icon: Building2 },
    { label: 'Clientes da zona rural', href: '/rural-clients', icon: Sprout },
    { label: 'Rotas operacionais', href: '/operational-routes', icon: Waypoints },
    { label: 'Frete automático', href: '/freight', icon: Calculator, keywords: 'tabela simulador regiões' },
    { label: 'Corredores monitorados', href: '/corridors', icon: Route },
    { label: 'Cercas virtuais', href: '/geofences', icon: MapPinned, keywords: 'geofences' },
    { label: 'Validação de endereços', href: '/address-resolution', icon: MapPinned, keywords: 'geocodificação mapa coordenadas ambiguidades' },
    { label: 'Estoque e almoxarifado', href: '/stock', icon: Package },
    { label: 'Inventário logístico', href: '/inventory', icon: Warehouse },
  ] },
  { id: 'reports', label: 'Relatórios e auditoria', icon: ChartColumn, items: [
    { label: 'Relatórios da frota', href: '/reports', icon: ChartColumn },
    { label: 'Produtividade', href: '/productivity', icon: ChartNoAxesCombined },
    { label: 'Relatórios de ocorrências', href: '/occurrence-reports', icon: ClipboardList },
    { label: 'Histórico de importações', href: '/ingestion-reports', icon: FolderClock },
    { label: 'Resumo de notas importadas', href: '/imported-notes-summary', icon: FileSpreadsheet },
    { label: 'Auditoria de cargas', href: '/load-extraction-audit', icon: FileSearch },
    { label: 'Auditoria de dados', href: '/data-audit', icon: DatabaseZap, roles: ['owner', 'admin'] },
  ] },
  { id: 'system', label: 'Sistema', icon: Settings, items: [
    { label: 'Central de ajuda', href: '/help', icon: LifeBuoy, keywords: 'ajuda suporte orientação guia' },
    { label: 'Equipe e acessos', href: '/team', icon: UserCog, roles: ['owner', 'admin'] },
    { label: 'Integrações', href: '/integration-health', icon: Plug },
    { label: 'Configurações', href: '/settings', icon: Settings },
  ] },
];

export function isNavigationActive(path: string, href: string) {
  return path === href || (href !== '/' && path.startsWith(`${href}/`));
}

const routeAliases: Record<string, string> = {
  '/billing': '/cte-hub', '/cte-monitor': '/cte-hub', '/regions': '/freight', '/routes': '/corridors',
};

export function findNavigationPage(pathname: string) {
  const path = routeAliases[pathname] ?? (pathname.startsWith('/occurrences/') ? '/occurrence-reports' : pathname);
  for (const section of navigationSections) {
    const item = section.items
      .filter(entry => isNavigationActive(path, entry.href))
      .sort((left, right) => right.href.length - left.href.length)[0];
    if (item) return { section, item, isDetail: pathname !== item.href && !(pathname in routeAliases) };
  }
  return undefined;
}

export function searchNavigation(query: string) {
  return navigationSections.map(section => ({ ...section,
    items: section.items.filter(item => matchesSearch(query, section.label, item.label, item.keywords)),
  })).filter(section => section.items.length > 0);
}
