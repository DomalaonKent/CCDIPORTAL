-- I-run isang beses sa Query Tool. Rates galing sa lumang system (FeeSettingsSeeder).
INSERT INTO fee_settings (code, name, category, amount, sort_order) VALUES
('tuition_per_unit','Tuition per Unit','rate',364,1),('lab_fee_per_subject','Lab Fee per Subject','rate',1656,2),
('entrepreneurship_fee','Entrepreneurship Fee','rate',600,3),
('misc_registration','Registration Fee','miscellaneous',600,10),('misc_lms','LMS Fee','miscellaneous',450,11),
('misc_library','Library Fee','miscellaneous',450,12),('misc_athletic','Athletic Fee','miscellaneous',900,13),
('misc_prisaa','PRISAA Fee','miscellaneous',300,14),('misc_publication','Publication Fee','miscellaneous',200,15),
('misc_av','Audio-Visual Fee','miscellaneous',250,16),('misc_id','ID Fee','miscellaneous',300,17),
('misc_biccs','BICCS/PCCL/League Fee','miscellaneous',150,18),('misc_faculty','Faculty Development','miscellaneous',250,19),
('misc_guidance','Guidance Services','miscellaneous',225,20),('misc_medical','Medical Fee','other',300,21),
('misc_insurance','Insurance Fee','other',100,22),('misc_cultural','Cultural Arts Fee','other',175,23),
('misc_maintenance','Maintenance Fee','other',400,24),
('term_1_pct','Upon Registration','term',0,31),('term_2_pct','Prelim','term',30,32),('term_3_pct','Midterm','term',30,33),
('term_4_pct','Semi-Final','term',25,34),('term_5_pct','Final','term',15,35)
ON CONFLICT (code) DO NOTHING;