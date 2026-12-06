package com.lavadero.api.operations.service;

import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.BusinessDayStatus;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.operations.web.ShiftDtos.OpenShiftRequest;
import com.lavadero.api.security.CallerRoles;
import jakarta.persistence.EntityNotFoundException;
import java.util.List;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ShiftService {
    private final ShiftRepository shifts;
    private final BusinessDayService businessDays;

    public ShiftService(ShiftRepository shifts, BusinessDayService businessDays) {
        this.shifts = shifts;
        this.businessDays = businessDays;
    }

    @Transactional
    public Shift open(OpenShiftRequest request) {
        BusinessDay businessDay = businessDays.get(request.businessDayId());
        if (CallerRoles.isBelowGerente() && !businessDay.getBusinessDate().equals(CallerRoles.businessToday())) {
            throw new AccessDeniedException("Cashiers can only open shifts for today's business day");
        }
        if (businessDay.getStatus() != BusinessDayStatus.OPEN) {
            throw new IllegalArgumentException("Business day must be OPEN to open a shift");
        }
        // One drawer, one shift at a time: with two open, a ticket's cash could land in either corte.
        if (shifts.existsByBusinessDayIdAndStatus(request.businessDayId(), ShiftStatus.OPEN)) {
            throw new IllegalArgumentException("Close the open shift (corte) before opening another");
        }
        if (shifts.existsByBusinessDayIdAndShiftType(request.businessDayId(), request.shiftType())) {
            throw new IllegalArgumentException("Shift already exists for business day and type");
        }
        return shifts.save(new Shift(businessDay, request.shiftType()));
    }

    @Transactional(readOnly = true)
    public Shift get(Long id) {
        return shifts.findById(id).orElseThrow(() -> new EntityNotFoundException("Shift not found"));
    }

    @Transactional(readOnly = true)
    public List<Shift> list(Long businessDayId) {
        if (businessDayId == null) {
            throw new IllegalArgumentException("business_day_id is required");
        }
        businessDays.get(businessDayId);
        return shifts.findByBusinessDayIdOrderByShiftTypeAsc(businessDayId);
    }
}
