package com.lavadero.api.attendance.service;

import com.lavadero.api.attendance.domain.AttendanceRecord;
import com.lavadero.api.attendance.domain.AttendanceStatus;
import com.lavadero.api.attendance.repository.AttendanceRepository;
import com.lavadero.api.attendance.web.AttendanceDtos.CreateAttendanceRequest;
import com.lavadero.api.attendance.web.AttendanceDtos.UpdateAttendanceRequest;
import com.lavadero.api.catalog.domain.Employee;
import com.lavadero.api.catalog.repository.EmployeeRepository;
import com.lavadero.api.payroll.domain.PayrollPeriodStatus;
import com.lavadero.api.payroll.repository.PayrollPeriodRepository;
import com.lavadero.api.security.CallerRoles;
import jakarta.persistence.EntityNotFoundException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttendanceService {
    private static final Set<AttendanceStatus> PLANNED_AHEAD = EnumSet.of(AttendanceStatus.REST_DAY,
            AttendanceStatus.SUSPENDED);

    private final AttendanceRepository records;
    private final EmployeeRepository employees;
    private final PayrollPeriodRepository payrollPeriods;

    public AttendanceService(AttendanceRepository records, EmployeeRepository employees,
            PayrollPeriodRepository payrollPeriods) {
        this.records = records;
        this.employees = employees;
        this.payrollPeriods = payrollPeriods;
    }

    @Transactional(readOnly = true)
    public List<AttendanceRecord> listByDate(LocalDate date) {
        return records.findByWorkDateOrderByEmployeeFullNameAsc(date);
    }

    @Transactional(readOnly = true)
    public List<AttendanceRecord> listByEmployee(Long employeeId, LocalDate from, LocalDate to) {
        return records.findByEmployeeIdAndWorkDateBetweenOrderByWorkDateAsc(employeeId, from, to);
    }

    @Transactional
    public AttendanceRecord create(CreateAttendanceRequest request) {
        Employee employee = employees.findById(request.employeeId())
                .orElseThrow(() -> new EntityNotFoundException("Employee not found"));
        records.findByTenantIdAndEmployeeIdAndWorkDate(1L, request.employeeId(), request.workDate())
                .ifPresent(existing -> {
                    throw new IllegalArgumentException("Attendance record already exists for this employee and date");
                });
        AttendanceStatus status = resolveStatus(request.status(), request.absence(), AttendanceStatus.PRESENT);
        checkCanRecord(request.workDate(), status);
        // "Now" is only a real entrada for today's row; a correction to another day has no known time.
        boolean isToday = request.workDate().equals(CallerRoles.businessToday());
        Instant clockIn = request.clockIn() != null
                ? request.clockIn()
                : (status.countsAsPresent() && isToday ? Instant.now() : null);
        String note = request.note() != null && !request.note().isBlank() ? request.note().trim() : null;
        return records.save(new AttendanceRecord(employee, request.workDate(), clockIn, status, note));
    }

    @Transactional
    public AttendanceRecord update(Long id, UpdateAttendanceRequest request) {
        AttendanceRecord record = records.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Attendance record not found"));
        AttendanceStatus status = resolveStatus(request.status(), request.absence(), null);
        checkCanRecord(record.getWorkDate(), status != null ? status : record.getStatus());
        // When the row is transitioning from a non-present status (ABSENT,
        // REST_DAY, SICK, etc.) up to PRESENT and the caller didn't supply
        // a clockIn, stamp `now()` so the row carries an entrada — matches
        // the create path and avoids a PRESENT row with a null clockIn.
        Instant clockIn = request.clockIn();
        if (clockIn == null && status == AttendanceStatus.PRESENT && record.getClockIn() == null
                && record.getWorkDate().equals(CallerRoles.businessToday())) {
            clockIn = Instant.now();
        }
        record.update(clockIn, request.clockOut(), status, request.note());
        // Force lazy `employee` to initialize while the session is still open so
        // the controller can render employeeName without a LazyInitializationException.
        record.getEmployee().getFullName();
        return record;
    }

    // Attendance drives the falta penalty, so it must not move once that week's pay is locked, and only
    // planned days off can be entered ahead of time.
    private void checkCanRecord(LocalDate workDate, AttendanceStatus status) {
        if (CallerRoles.isBelowGerente() && !workDate.equals(CallerRoles.businessToday())) {
            throw new AccessDeniedException("Cashiers can only record today's attendance");
        }
        if (workDate.isAfter(CallerRoles.businessToday()) && !PLANNED_AHEAD.contains(status)) {
            throw new IllegalArgumentException("Only rest days and permissions can be recorded ahead of time");
        }
        if (payrollPeriods.existsByStatusAndStartDateLessThanEqualAndEndDateGreaterThanEqual(
                PayrollPeriodStatus.LOCKED, workDate, workDate)) {
            throw new IllegalArgumentException("Payroll for this week is locked; attendance can no longer change");
        }
    }

    @Transactional(readOnly = true)
    public long countAbsences(Long employeeId, LocalDate from, LocalDate to) {
        return records.countAbsences(employeeId, from, to);
    }

    @Transactional(readOnly = true)
    public long countPresentDays(Long employeeId, LocalDate from, LocalDate to) {
        return records.countPresentDays(employeeId, from, to);
    }

    // Resolve status from the request, honoring explicit `status` first and falling
    // back to the legacy `absence` boolean. When neither is provided, returns the
    // supplied fallback (null on update to leave the existing status untouched).
    private AttendanceStatus resolveStatus(AttendanceStatus status, Boolean absence, AttendanceStatus fallback) {
        if (status != null) return status;
        if (absence != null) return absence ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT;
        return fallback;
    }
}
