package com.lavadero.api.reports.service;

import com.lavadero.api.cash.domain.ShiftCloseSummary;
import com.lavadero.api.cash.repository.ShiftCloseSummaryRepository;
import com.lavadero.api.inventory.domain.MovementType;
import com.lavadero.api.inventory.repository.ProductMovementRepository;
import com.lavadero.api.money.repository.EmployeeAdvanceRepository;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.PaymentMethod;
import com.lavadero.api.money.repository.ExpenseRepository;
import com.lavadero.api.money.repository.WithdrawalRepository;
import com.lavadero.api.operations.domain.Ticket;
import com.lavadero.api.operations.domain.TicketAssignment;
import com.lavadero.api.operations.domain.TicketStatus;
import com.lavadero.api.operations.repository.BusinessDayRepository;
import com.lavadero.api.operations.repository.PrepaidPackageRepository;
import com.lavadero.api.operations.repository.TicketAssignmentRepository;
import com.lavadero.api.operations.repository.TicketRepository;
import com.lavadero.api.payroll.domain.PayrollPeriod;
import com.lavadero.api.payroll.repository.PayrollPeriodRepository;
import com.lavadero.api.reports.domain.HistoricalDailySnapshot;
import com.lavadero.api.reports.repository.HistoricalDailySnapshotRepository;
import com.lavadero.api.reports.web.DailySummaryDtos.DailySummaryResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.CashVarianceResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.CashVarianceRow;
import com.lavadero.api.reports.web.DailySummaryDtos.DailySummaryRangeResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.EmployeePerformanceResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.EmployeePerformanceRow;
import com.lavadero.api.reports.web.DailySummaryDtos.ExportPreviewResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.HistoricalRangeResponse;
import com.lavadero.api.reports.web.DailySummaryDtos.HistoricalSnapshotRow;
import com.lavadero.api.reports.web.DailySummaryDtos.MonthlySummaryResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DailySummaryService {
    private static final BigDecimal ZERO = new BigDecimal("0.00");
    private static final BigDecimal ONE_HUNDRED = new BigDecimal("100.00");
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("America/Monterrey");
    private static final String LIVE_SOURCE = "LIVE";

    private final TicketRepository tickets;
    private final ExpenseRepository expenses;
    private final WithdrawalRepository withdrawals;
    private final EmployeeAdvanceRepository advances;
    private final ShiftCloseSummaryRepository closeSummaries;
    private final TicketAssignmentRepository assignments;
    private final ProductMovementRepository inventoryMovements;
    private final PayrollPeriodRepository payrollPeriods;
    private final HistoricalDailySnapshotRepository historicalSnapshots;
    private final PrepaidPackageRepository prepaidPackages;
    private final BusinessDayRepository businessDays;

    public DailySummaryService(TicketRepository tickets, ExpenseRepository expenses, WithdrawalRepository withdrawals,
            EmployeeAdvanceRepository advances, ShiftCloseSummaryRepository closeSummaries,
            TicketAssignmentRepository assignments, ProductMovementRepository inventoryMovements,
            PayrollPeriodRepository payrollPeriods, HistoricalDailySnapshotRepository historicalSnapshots,
            PrepaidPackageRepository prepaidPackages, BusinessDayRepository businessDays) {
        this.tickets = tickets;
        this.expenses = expenses;
        this.withdrawals = withdrawals;
        this.advances = advances;
        this.closeSummaries = closeSummaries;
        this.assignments = assignments;
        this.inventoryMovements = inventoryMovements;
        this.payrollPeriods = payrollPeriods;
        this.historicalSnapshots = historicalSnapshots;
        this.prepaidPackages = prepaidPackages;
        this.businessDays = businessDays;
    }

    @Transactional(readOnly = true)
    public DailySummaryResponse get(LocalDate date) {
        List<Ticket> dailyTickets = tickets.findAll(forDate(date), Sort.by("createdAt").descending());

        long carsWashed = dailyTickets.stream()
                .filter(ticket -> ticket.getStatus() != TicketStatus.VOIDED)
                .count();
        long courtesyCount = dailyTickets.stream()
                .filter(ticket -> ticket.getStatus() != TicketStatus.VOIDED)
                .filter(Ticket::isCourtesy)
                .count();
        long voidedCount = dailyTickets.stream()
                .filter(ticket -> ticket.getStatus() == TicketStatus.VOIDED)
                .count();

        List<Ticket> paidTickets = dailyTickets.stream()
                .filter(ticket -> ticket.getStatus() != TicketStatus.VOIDED)
                .filter(ticket -> !ticket.isCourtesy())
                .toList();
        BigDecimal ticketRevenue = paidTickets.stream().map(Ticket::getPriceAmount).reduce(ZERO, BigDecimal::add);
        BigDecimal cashRevenue = paidTickets.stream()
                .filter(ticket -> ticket.getPaymentMethod() == PaymentMethod.CASH)
                .map(Ticket::getPriceAmount).reduce(ZERO, BigDecimal::add);
        BigDecimal cardRevenue = paidTickets.stream()
                .filter(ticket -> ticket.getPaymentMethod() == PaymentMethod.CARD)
                .map(Ticket::getPriceAmount).reduce(ZERO, BigDecimal::add);
        BigDecimal transferRevenue = paidTickets.stream()
                .filter(ticket -> ticket.getPaymentMethod() == PaymentMethod.TRANSFER)
                .map(Ticket::getPriceAmount).reduce(ZERO, BigDecimal::add);
        BigDecimal inventorySalesRevenue = inventoryMovements.sumTotalAmountByTypeAndDateBetween(
                MovementType.SALE, startInstant(date), endInstant(date));
        // Cost of goods (cash-basis): what we paid to restock. Netted against
        // miscelanea sales so the result shows real margin, not gross sales.
        BigDecimal inventoryPurchaseCost = inventoryMovements.sumTotalAmountByTypeAndDateBetween(
                MovementType.PURCHASE, startInstant(date), endInstant(date));
        // Prepaid package income is recognized at point of sale (cash-basis): the
        // money lands in this day's cash, redemption washes are recorded at $0.
        BigDecimal prepaidSalesRevenue = prepaidPackages.sumForDate(date);

        // Operating result = revenue - real operating costs. Gastos (now including
        // auto-logged nomina) and cost of goods are the costs. Retiros (cash moves)
        // and prestamos (loans) are NOT costs; they're reported separately and left
        // out of the result.
        BigDecimal expensesTotal = expenses.sumForDate(date);
        BigDecimal withdrawalsTotal = withdrawals.sumForDate(date);
        BigDecimal advancesTotal = advances.sumForDate(date);
        BigDecimal result = ticketRevenue.add(inventorySalesRevenue).add(prepaidSalesRevenue)
                .subtract(expensesTotal).subtract(inventoryPurchaseCost);
        List<Ticket> recentTickets = dailyTickets.stream().limit(10).toList();
        List<ShiftCloseSummary> closes = closeSummaries.findByShiftBusinessDayBusinessDate(date);
        BigDecimal cashVariance = closes.isEmpty()
                ? null
                : closes.stream().map(ShiftCloseSummary::getVariance).reduce(ZERO, BigDecimal::add);

        return DailySummaryResponse.from(date, carsWashed, ticketRevenue, cashRevenue, cardRevenue, transferRevenue,
                inventorySalesRevenue, prepaidSalesRevenue, inventoryPurchaseCost, expensesTotal, withdrawalsTotal,
                advancesTotal, result, courtesyCount, voidedCount, recentTickets, cashVariance);
    }

    @Transactional(readOnly = true)
    public DailySummaryRangeResponse getRange(LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<DailySummaryResponse> days = from.datesUntil(to.plusDays(1))
                .map(this::get)
                .toList();
        long carsWashed = days.stream().mapToLong(DailySummaryResponse::carsWashed).sum();
        long courtesyCount = days.stream().mapToLong(DailySummaryResponse::courtesyCount).sum();
        long voidedCount = days.stream().mapToLong(DailySummaryResponse::voidedCount).sum();
        BigDecimal ticketRevenue = sum(days.stream().map(DailySummaryResponse::ticketRevenue).toList());
        BigDecimal inventorySalesRevenue = sum(days.stream().map(DailySummaryResponse::inventorySalesRevenue).toList());
        BigDecimal prepaidSalesRevenue = sum(days.stream().map(DailySummaryResponse::prepaidSalesRevenue).toList());
        BigDecimal inventoryPurchaseCost = sum(days.stream().map(DailySummaryResponse::inventoryPurchaseCost).toList());
        // expensesTotal is gastos-only (incl. auto-logged nomina); retiros/prestamos
        // are tracked separately below and excluded from the operating result.
        BigDecimal expensesTotal = sum(days.stream().map(DailySummaryResponse::expensesTotal).toList());
        BigDecimal withdrawalsTotal = sum(withdrawals.findByWithdrawalDateBetweenOrderByWithdrawalDateDescCreatedAtDesc(from, to)
                .stream().map(item -> item.getAmount()).toList());
        BigDecimal advancesTotal = sum(advances.findByAdvanceDateBetween(from, to)
                .stream().map(item -> item.getAmount()).toList());
        BigDecimal cashVariance = sumNullable(days.stream().map(DailySummaryResponse::cashVariance).toList());
        // Range result = sum of the per-day results so it ties out to the daily rows.
        BigDecimal result = sum(days.stream().map(DailySummaryResponse::result).toList());

        return new DailySummaryRangeResponse(from, to, carsWashed, ticketRevenue, inventorySalesRevenue,
                prepaidSalesRevenue, inventoryPurchaseCost, expensesTotal, withdrawalsTotal, advancesTotal, result,
                courtesyCount, voidedCount, cashVariance, days);
    }

    @Transactional(readOnly = true)
    public MonthlySummaryResponse getMonthly(int year, int month) {
        YearMonth yearMonth = YearMonth.of(year, month);
        DailySummaryRangeResponse range = getRange(yearMonth.atDay(1), yearMonth.atEndOfMonth());
        return new MonthlySummaryResponse(year, month, range.from(), range.to(), range.carsWashed(),
                range.ticketRevenue(), range.inventorySalesRevenue(), range.prepaidSalesRevenue(),
                range.inventoryPurchaseCost(), range.expensesTotal(), range.withdrawalsTotal(), range.advancesTotal(),
                range.result(), range.courtesyCount(), range.voidedCount(), range.cashVariance(), range.days());
    }

    @Transactional(readOnly = true)
    public CashVarianceResponse cashVariance(LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<CashVarianceRow> rows = closeSummaries
                .findByShiftBusinessDayBusinessDateBetweenOrderByShiftBusinessDayBusinessDateAsc(from, to)
                .stream()
                .map(summary -> new CashVarianceRow(
                        summary.getShift().getBusinessDay().getBusinessDate(),
                        summary.getShift().getId(),
                        summary.getShift().getShiftType().name(),
                        summary.getExpectedCash(),
                        summary.getTotalCounted(),
                        summary.getVariance(),
                        summary.getClosingReason()))
                .toList();
        return new CashVarianceResponse(from, to, sum(rows.stream().map(CashVarianceRow::expectedCash).toList()),
                sum(rows.stream().map(CashVarianceRow::totalCounted).toList()),
                sum(rows.stream().map(CashVarianceRow::variance).toList()), rows);
    }

    @Transactional(readOnly = true)
    public EmployeePerformanceResponse employeePerformance(LocalDate from, LocalDate to) {
        validateRange(from, to);
        Map<Long, EmployeeTotals> totals = new HashMap<>();
        for (TicketAssignment assignment : assignments.findActiveInDateRange(from, to)) {
            Ticket ticket = assignment.getTicket();
            BigDecimal share = assignment.getSharePct().divide(ONE_HUNDRED, 4, RoundingMode.HALF_UP);
            BigDecimal revenueShare = ticket.isCourtesy()
                    ? ZERO
                    : ticket.getPriceAmount().multiply(share);
            totals.computeIfAbsent(assignment.getEmployee().getId(),
                            id -> new EmployeeTotals(assignment.getEmployee().getFullName()))
                    .add(share, revenueShare);
        }
        List<EmployeePerformanceRow> rows = totals.entrySet().stream()
                .map(entry -> new EmployeePerformanceRow(entry.getKey(), entry.getValue().name,
                        entry.getValue().carsWashed, entry.getValue().ticketRevenue, entry.getValue().ticketCount))
                .sorted(Comparator.comparing(EmployeePerformanceRow::carsWashed).reversed())
                .toList();
        return new EmployeePerformanceResponse(from, to, rows);
    }

    @Transactional(readOnly = true)
    public ExportPreviewResponse exportPreview(String type, LocalDate from, LocalDate to) {
        validateRange(from, to);
        List<Ticket> rangeTickets = tickets.findAll(forRange(from, to), Sort.by("createdAt").ascending());
        BigDecimal ticketRevenue = rangeTickets.stream()
                .filter(ticket -> ticket.getStatus() != TicketStatus.VOIDED)
                .filter(ticket -> !ticket.isCourtesy())
                .map(Ticket::getPriceAmount)
                .reduce(ZERO, BigDecimal::add);
        BigDecimal expensesTotal = sum(expenses.findByExpenseDateBetweenOrderByExpenseDateDescCreatedAtDesc(from, to)
                .stream().map(item -> item.getAmount()).toList());
        BigDecimal withdrawalsTotal = sum(withdrawals.findByWithdrawalDateBetweenOrderByWithdrawalDateDescCreatedAtDesc(from, to)
                .stream().map(item -> item.getAmount()).toList());
        BigDecimal advancesTotal = sum(advances.findByAdvanceDateBetween(from, to)
                .stream().map(item -> item.getAmount()).toList());
        int shiftCloseCount = closeSummaries
                .findByShiftBusinessDayBusinessDateBetweenOrderByShiftBusinessDayBusinessDateAsc(from, to).size();
        int inventoryMovementCount = inventoryMovements
                .findByMovementDateBetweenOrderByMovementDateAscCreatedAtAsc(startInstant(from), endInstant(to)).size();
        int payrollPeriodCount = payrollPeriods
                .findByStartDateLessThanEqualAndEndDateGreaterThanEqualOrderByStartDateAsc(to, from).size();
        return new ExportPreviewResponse(type, from, to, rangeTickets.size(), ticketRevenue, expensesTotal,
                withdrawalsTotal, advancesTotal, shiftCloseCount, inventoryMovementCount, payrollPeriodCount);
    }

    @Transactional(readOnly = true)
    public HistoricalRangeResponse getHistorical(LocalDate from, LocalDate to) {
        validateRange(from, to);
        // Snapshots hold the pre-launch spreadsheet; every day the app has run since comes from
        // the live ledgers, so dashboards and AI baselines keep moving after go-live.
        Map<LocalDate, HistoricalSnapshotRow> rows = new TreeMap<>();
        for (HistoricalDailySnapshot s : historicalSnapshots.findBySnapshotDateBetweenOrderBySnapshotDateAsc(from, to)) {
            rows.put(s.getSnapshotDate(), new HistoricalSnapshotRow(s.getSnapshotDate(), s.getTotalCars(),
                    s.getRevenueMxn(), s.getExpensesMxn(), s.getResultadoMxn(), s.getSource()));
        }
        for (BusinessDay day : businessDays.findByBusinessDateBetweenOrderByBusinessDateAsc(from, to)) {
            rows.computeIfAbsent(day.getBusinessDate(), date -> {
                DailySummaryResponse live = get(date);
                return new HistoricalSnapshotRow(date, Math.toIntExact(live.carsWashed()), live.ticketRevenue(),
                        live.expensesTotal(), live.result(), LIVE_SOURCE);
            });
        }
        List<HistoricalSnapshotRow> days = List.copyOf(rows.values());
        long totalCars = days.stream()
                .filter(d -> d.totalCars() != null)
                .mapToLong(HistoricalSnapshotRow::totalCars)
                .sum();
        BigDecimal totalRevenue = sum(days.stream().map(HistoricalSnapshotRow::revenueMxn).toList());
        BigDecimal totalExpenses = sum(days.stream().map(HistoricalSnapshotRow::expensesMxn).toList());
        BigDecimal totalResultado = sum(days.stream().map(HistoricalSnapshotRow::resultadoMxn).toList());
        return new HistoricalRangeResponse(from, to, days.size(), totalCars,
                totalRevenue, totalExpenses, totalResultado, days);
    }

    public List<Ticket> ticketsInRange(LocalDate from, LocalDate to) {
        validateRange(from, to);
        return tickets.findAll(forRange(from, to), Sort.by("createdAt").ascending());
    }

    // A business date is a Monterrey calendar day; a UTC window would push evening sales into tomorrow.
    public static Instant startInstant(LocalDate date) {
        return date.atStartOfDay(BUSINESS_ZONE).toInstant();
    }

    public static Instant endInstant(LocalDate date) {
        return date.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant().minusNanos(1);
    }

    private Specification<Ticket> forDate(LocalDate date) {
        return (root, query, cb) -> cb.equal(root.get("businessDay").get("businessDate"), date);
    }

    private Specification<Ticket> forRange(LocalDate from, LocalDate to) {
        return (root, query, cb) -> cb.between(root.get("businessDay").get("businessDate"), from, to);
    }

    private void validateRange(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new IllegalArgumentException("Date range is invalid");
        }
    }

    private BigDecimal sum(List<BigDecimal> values) {
        return values.stream().reduce(ZERO, BigDecimal::add);
    }

    private BigDecimal sumNullable(List<BigDecimal> values) {
        List<BigDecimal> present = values.stream().filter(value -> value != null).toList();
        return present.isEmpty() ? null : sum(present);
    }

    private static final class EmployeeTotals {
        private final String name;
        private BigDecimal carsWashed = ZERO;
        private BigDecimal ticketRevenue = ZERO;
        private long ticketCount;

        private EmployeeTotals(String name) {
            this.name = name;
        }

        private void add(BigDecimal carsWashed, BigDecimal ticketRevenue) {
            this.carsWashed = this.carsWashed.add(carsWashed);
            this.ticketRevenue = this.ticketRevenue.add(ticketRevenue);
            this.ticketCount++;
        }
    }
}
