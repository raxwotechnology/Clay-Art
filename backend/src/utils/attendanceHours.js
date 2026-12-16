/**
 * Compute worked minutes, break minutes, overtime minutes, late minutes, and missing hours
 * from checkInTime, checkOutTime, breakTimes, and AttendancePolicy.
 */
export const computeAttendanceHours = ({
    checkInTime,
    checkOutTime,
    breakTimes = [],
    policy = null,
    referenceDate = new Date(),
}) => {
    const expectedHours = policy?.expectedDailyHours ?? 8;
    const graceMinutes = policy?.lateGraceMinutes ?? 15;
    const overtimeEligible = policy?.overtimeEligible !== false;

    // 1. Calculate break minutes
    let breakMinutes = 0;
    for (const br of breakTimes || []) {
        if (br.startTime && br.endTime) {
            const diff = (new Date(br.endTime) - new Date(br.startTime)) / 60000;
            if (diff > 0) breakMinutes += diff;
        }
    }
    breakMinutes = Math.round(breakMinutes);

    // 2. Calculate late minutes against policy workStartTime (HH:mm)
    let lateMinutes = 0;
    if (checkInTime && policy?.workStartTime) {
        const [hh, mm] = policy.workStartTime.split(':').map(Number);
        if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
            const d = new Date(checkInTime);
            const scheduledStart = new Date(d);
            scheduledStart.setHours(hh, mm, 0, 0);
            const diffMin = Math.floor((d - scheduledStart) / 60000);
            if (diffMin > graceMinutes) {
                lateMinutes = diffMin;
            }
        }
    }

    // 3. Calculate total worked, overtime, and missing hours
    let totalWorkedMinutes = 0;
    let overtimeMinutes = 0;
    let missingHours = 0;

    if (checkInTime && checkOutTime) {
        const grossMinutes = Math.max(0, (new Date(checkOutTime) - new Date(checkInTime)) / 60000);
        totalWorkedMinutes = Math.max(0, Math.round(grossMinutes - breakMinutes));
        const expectedMinutes = expectedHours * 60;

        if (overtimeEligible && totalWorkedMinutes > expectedMinutes) {
            overtimeMinutes = totalWorkedMinutes - expectedMinutes;
        }
        if (totalWorkedMinutes < expectedMinutes) {
            missingHours = +((expectedMinutes - totalWorkedMinutes) / 60).toFixed(2);
        }
    }

    const totalWorkedHours = +(totalWorkedMinutes / 60).toFixed(2);
    const breakHours = +(breakMinutes / 60).toFixed(2);
    const overtimeHours = +(overtimeMinutes / 60).toFixed(2);

    return {
        breakMinutes,
        breakHours,
        totalWorkedMinutes,
        totalWorkedHours,
        lateMinutes,
        overtimeMinutes,
        overtimeHours,
        missingHours,
    };
};
