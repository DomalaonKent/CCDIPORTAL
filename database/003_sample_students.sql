-- =====================================================================
-- CCDIPORTAL - 003: Courses + 10 sample students (para may pang-login)
-- I-run sa Query Tool ng database na CCDIPORTAL, pagkatapos ng 002.
-- Sample password ng lahat ng students:  Student@123
-- Pwede itong i-run ulit nang walang duplicate (ON CONFLICT DO NOTHING).
-- =====================================================================
BEGIN;

-- Courses (kapareho ng listahan sa registration page)
UPDATE courses SET name = 'BS Information Technology' WHERE code = 'BSIT';
INSERT INTO courses (code, name) VALUES
    ('ACT-NET',  'Associate in Computer Technology - Networking'),
    ('BSCS',     'BS Computer Science'),
    ('BSIS',     'BS Information Systems'),
    ('BSET-ELX', 'BS Engineering Technology - Electronics'),
    ('BSET-ELE', 'BS Engineering Technology - Electrical')
ON CONFLICT (code) DO NOTHING;

-- 10 sample students: users (login) + students (profile) + accounts (ledger account)
WITH sample(email, student_number, last_name, first_name, middle_name, gender, birthday, phone, course_code, year_level) AS (
    VALUES
    ('juan.delacruz@student.ccdi.edu.ph',    '2026-0001', 'Dela Cruz',  'Juan',   'Pedro',      'Male',   DATE '2007-03-14', '09171230001', 'BSIT',     1),
    ('maria.santos@student.ccdi.edu.ph',     '2026-0002', 'Santos',     'Maria',  'Lopez',      'Female', DATE '2006-07-21', '09171230002', 'BSIT',     2),
    ('jose.reyes@student.ccdi.edu.ph',       '2026-0003', 'Reyes',      'Jose',   'Garcia',     'Male',   DATE '2005-11-02', '09171230003', 'BSCS',     3),
    ('ana.garcia@student.ccdi.edu.ph',       '2026-0004', 'Garcia',     'Ana',    'Mendoza',    'Female', DATE '2007-01-30', '09171230004', 'BSIS',     1),
    ('mark.ramos@student.ccdi.edu.ph',       '2026-0005', 'Ramos',      'Mark',   'Villanueva', 'Male',   DATE '2006-05-18', '09171230005', 'ACT-NET',  2),
    ('grace.mendoza@student.ccdi.edu.ph',    '2026-0006', 'Mendoza',    'Grace',  'Flores',     'Female', DATE '2004-09-09', '09171230006', 'BSET-ELX', 4),
    ('paolo.torres@student.ccdi.edu.ph',     '2026-0007', 'Torres',     'Paolo',  'Bautista',   'Male',   DATE '2005-12-25', '09171230007', 'BSIT',     3),
    ('angela.navarro@student.ccdi.edu.ph',   '2026-0008', 'Navarro',    'Angela', 'Castro',     'Female', DATE '2007-04-11', '09171230008', 'BSCS',     1),
    ('carlo.villanueva@student.ccdi.edu.ph', '2026-0009', 'Villanueva', 'Carlo',  'Aquino',     'Male',   DATE '2006-08-03', '09171230009', 'BSET-ELE', 2),
    ('bea.aquino@student.ccdi.edu.ph',       '2026-0010', 'Aquino',     'Bea',    'Domingo',    'Female', DATE '2004-02-27', '09171230010', 'BSIS',     4)
), new_users AS (
    INSERT INTO users (email, password_hash, role, must_change_password)
    SELECT email, crypt('Student@123', gen_salt('bf', 12)), 'student', FALSE FROM sample
    ON CONFLICT (email) DO NOTHING
    RETURNING id, email
), new_students AS (
    INSERT INTO students (user_id, student_number, last_name, first_name, middle_name, gender, birthday, phone,
                          course_id, year_level, status, enrollment_date,
                          address_barangay, address_city, address_province, address_zip)
    SELECT u.id, s.student_number, s.last_name, s.first_name, s.middle_name, s.gender, s.birthday, s.phone,
           c.id, s.year_level, 'active', DATE '2026-06-01',
           'Cabid-an', 'Sorsogon City', 'Sorsogon', '4700'
      FROM new_users u
      JOIN sample s  USING (email)
      JOIN courses c ON c.code = s.course_code
    RETURNING id
)
INSERT INTO accounts (student_id, account_number)
SELECT id, 'ACC-2026-' || lpad(id::text, 4, '0') FROM new_students;

COMMIT;
