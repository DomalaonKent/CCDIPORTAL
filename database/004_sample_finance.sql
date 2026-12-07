-- =====================================================================
-- CCDIPORTAL - 004: Sample assessments, payment terms at payments
-- para may laman ang dashboards ng 10 sample students.
-- I-run sa Query Tool ng CCDIPORTAL, pagkatapos ng 003.
-- Pwede ulit i-run (nilalaktawan ang may assessment na).
-- =====================================================================
DO $$
DECLARE
    s            RECORD;
    cur_term     BIGINT;
    idx          INT := 0;
    a_id         BIGINT;
    t_id         BIGINT;
    total        NUMERIC;
    amt          NUMERIC;
    paid_total   NUMERIC;
    paid_terms   INT;
    i            INT;
    term_names   TEXT[]    := ARRAY['Upon Registration', 'Prelim', 'Midterm', 'Finals'];
    pcts         NUMERIC[] := ARRAY[30, 25, 25, 20];
    due_offsets  INT[]     := ARRAY[-120, -75, -30, 15];      -- araw mula ngayon
    channels     TEXT[]    := ARRAY['cash', 'gcash', 'bank'];
    pay_ts       TIMESTAMPTZ;
BEGIN
    SELECT id INTO cur_term FROM academic_terms WHERE is_current;
    IF cur_term IS NULL THEN
        RAISE EXCEPTION 'Walang current academic term. I-run muna ang CCDIPORTAL.sql.';
    END IF;

    FOR s IN
        SELECT st.id, st.year_level, st.course_id, a.id AS account_id
          FROM students st JOIN accounts a ON a.student_id = st.id
         WHERE st.student_number BETWEEN '2026-0001' AND '2026-0010'
         ORDER BY st.student_number
    LOOP
        idx := idx + 1;
        CONTINUE WHEN EXISTS (SELECT 1 FROM student_assessments
                               WHERE student_id = s.id AND term_id = cur_term AND status = 'active');

        total := 20000 + COALESCE(s.year_level, 1) * 2500;
        paid_total := 0;
        paid_terms := idx % 4;                       -- 0 hanggang 3 na term ang bayad na

        INSERT INTO student_assessments (assessment_number, student_id, term_id, course_id, year_level,
                                         tuition_fee, other_fees, total_assessment, status)
        VALUES ('ASM-2026-' || lpad(s.id::text, 4, '0'), s.id, cur_term, s.course_id, COALESCE(s.year_level, 1),
                total - 3500, 3500, total, 'active')
        RETURNING id INTO a_id;

        FOR i IN 1..4 LOOP
            amt := round(total * pcts[i] / 100, 2);
            pay_ts := (current_date + due_offsets[i] - 3)::timestamptz + interval '10 hours';

            INSERT INTO student_payment_terms (assessment_id, term_name, term_order, percentage, amount, balance, due_date, status)
            VALUES (a_id, term_names[i], i, pcts[i], amt, amt, current_date + due_offsets[i],
                    (CASE WHEN due_offsets[i] < 0 THEN 'overdue' ELSE 'pending' END)::term_status)
            RETURNING id INTO t_id;

            IF i <= paid_terms THEN
                UPDATE student_payment_terms SET balance = 0, status = 'paid', paid_at = pay_ts WHERE id = t_id;
                INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
                                          amount, status, reference, or_number, payment_channel, paid_at, created_at)
                VALUES (s.account_id, s.id, a_id, cur_term, 'payment', 'tuition', term_names[i] || ' payment',
                        amt, 'paid', 'PAY-2026-' || lpad(s.id::text, 4, '0') || '-' || i,
                        'OR-2026-' || lpad(s.id::text, 4, '0') || '-' || i, channels[1 + (idx + i) % 3], pay_ts, pay_ts);
                paid_total := paid_total + amt;
            ELSIF i = paid_terms + 1 AND idx % 5 = 0 THEN
                -- partial payment
                UPDATE student_payment_terms SET balance = amt / 2, status = 'partial' WHERE id = t_id;
                INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
                                          amount, status, reference, or_number, payment_channel, paid_at, created_at)
                VALUES (s.account_id, s.id, a_id, cur_term, 'payment', 'tuition', term_names[i] || ' partial payment',
                        amt / 2, 'paid', 'PAY-2026-' || lpad(s.id::text, 4, '0') || '-' || i || 'P',
                        'OR-2026-' || lpad(s.id::text, 4, '0') || '-' || i || 'P', 'cash', now() - interval '2 days', now() - interval '2 days');
                paid_total := paid_total + amt / 2;
            END IF;
        END LOOP;

        UPDATE accounts SET balance = total - paid_total WHERE id = s.account_id;
    END LOOP;
END $$;