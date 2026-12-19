--
-- PostgreSQL database dump
--

\restrict AqqPofNgsAJWOomukFdpaby9Gmc7h6aI2xoFElamtidHR4psA0QOoOiaoclBCV4

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: AssignmentPriority; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."AssignmentPriority" AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH',
    'URGENT'
);


ALTER TYPE public."AssignmentPriority" OWNER TO kampushub;

--
-- Name: AssignmentStatus; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."AssignmentStatus" AS ENUM (
    'TODO',
    'IN_PROGRESS',
    'SUBMITTED',
    'COMPLETED',
    'OVERDUE'
);


ALTER TYPE public."AssignmentStatus" OWNER TO kampushub;

--
-- Name: AttendanceStatus; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."AttendanceStatus" AS ENUM (
    'PRESENT',
    'PERMITTED',
    'SICK',
    'ABSENT',
    'CANCELLED',
    'REPLACEMENT'
);


ALTER TYPE public."AttendanceStatus" OWNER TO kampushub;

--
-- Name: ExamType; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."ExamType" AS ENUM (
    'MIDTERM',
    'FINAL',
    'QUIZ',
    'PRACTICUM',
    'PRESENTATION',
    'THESIS_DEFENSE'
);


ALTER TYPE public."ExamType" OWNER TO kampushub;

--
-- Name: LectureType; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."LectureType" AS ENUM (
    'OFFLINE',
    'ONLINE',
    'HYBRID'
);


ALTER TYPE public."LectureType" OWNER TO kampushub;

--
-- Name: NotificationType; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."NotificationType" AS ENUM (
    'SYSTEM',
    'ASSIGNMENT',
    'SCHEDULE',
    'EXAM',
    'ATTENDANCE',
    'GRADE'
);


ALTER TYPE public."NotificationType" OWNER TO kampushub;

--
-- Name: Role; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."Role" AS ENUM (
    'STUDENT',
    'ADMIN'
);


ALTER TYPE public."Role" OWNER TO kampushub;

--
-- Name: SemesterType; Type: TYPE; Schema: public; Owner: kampushub
--

CREATE TYPE public."SemesterType" AS ENUM (
    'ODD',
    'EVEN'
);


ALTER TYPE public."SemesterType" OWNER TO kampushub;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: Assignment; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Assignment" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "courseId" text NOT NULL,
    title text NOT NULL,
    description text,
    deadline timestamp(3) without time zone NOT NULL,
    priority public."AssignmentPriority" DEFAULT 'MEDIUM'::public."AssignmentPriority" NOT NULL,
    status public."AssignmentStatus" DEFAULT 'TODO'::public."AssignmentStatus" NOT NULL,
    "attachmentUrl" text,
    "reminderAt" timestamp(3) without time zone,
    "submittedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Assignment" OWNER TO kampushub;

--
-- Name: Attendance; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Attendance" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "courseId" text NOT NULL,
    "meetingDate" timestamp(3) without time zone NOT NULL,
    status public."AttendanceStatus" NOT NULL,
    notes text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Attendance" OWNER TO kampushub;

--
-- Name: Course; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Course" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "semesterId" text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    credits integer NOT NULL,
    lecturer text,
    room text,
    color text DEFAULT '#4F46E5'::text NOT NULL,
    notes text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Course" OWNER TO kampushub;

--
-- Name: Exam; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Exam" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "courseId" text NOT NULL,
    type public."ExamType" NOT NULL,
    title text NOT NULL,
    "examDate" timestamp(3) without time zone NOT NULL,
    "startTime" text,
    "endTime" text,
    room text,
    topics text,
    "reminderAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Exam" OWNER TO kampushub;

--
-- Name: Grade; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Grade" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "courseId" text NOT NULL,
    "finalScore" numeric(5,2),
    letter text,
    weight numeric(4,2),
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Grade" OWNER TO kampushub;

--
-- Name: GradeComponent; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."GradeComponent" (
    id text NOT NULL,
    "gradeId" text NOT NULL,
    name text NOT NULL,
    score numeric(5,2) NOT NULL,
    weight numeric(5,2) NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."GradeComponent" OWNER TO kampushub;

--
-- Name: LegacyScheduledNotification; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."LegacyScheduledNotification" (
    id text CONSTRAINT "Notification_id_not_null" NOT NULL,
    "userId" text CONSTRAINT "Notification_userId_not_null" NOT NULL,
    type public."NotificationType" DEFAULT 'SYSTEM'::public."NotificationType" CONSTRAINT "Notification_type_not_null" NOT NULL,
    title text CONSTRAINT "Notification_title_not_null" NOT NULL,
    message text CONSTRAINT "Notification_message_not_null" NOT NULL,
    "readAt" timestamp(3) without time zone,
    "scheduledFor" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP CONSTRAINT "Notification_createdAt_not_null" NOT NULL
);


ALTER TABLE public."LegacyScheduledNotification" OWNER TO kampushub;

--
-- Name: Notification; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Notification" (
    id text NOT NULL,
    "userId" text NOT NULL,
    type public."NotificationType" DEFAULT 'SYSTEM'::public."NotificationType" NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    "readAt" timestamp(3) without time zone,
    "scheduledFor" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."Notification" OWNER TO kampushub;

--
-- Name: PasswordResetToken; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."PasswordResetToken" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "tokenHash" text NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "usedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."PasswordResetToken" OWNER TO kampushub;

--
-- Name: Profile; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Profile" (
    id text NOT NULL,
    "userId" text NOT NULL,
    name text NOT NULL,
    "studentId" text,
    university text,
    faculty text,
    major text,
    timezone text DEFAULT 'Asia/Jakarta'::text NOT NULL
);


ALTER TABLE public."Profile" OWNER TO kampushub;

--
-- Name: ReminderDelivery; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."ReminderDelivery" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'::text) NOT NULL
);


ALTER TABLE public."ReminderDelivery" OWNER TO kampushub;

--
-- Name: Schedule; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Schedule" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "courseId" text NOT NULL,
    "dayOfWeek" integer NOT NULL,
    "startTime" text NOT NULL,
    "endTime" text NOT NULL,
    room text,
    "lectureType" public."LectureType" DEFAULT 'OFFLINE'::public."LectureType" NOT NULL,
    "onlineUrl" text,
    "reminderMinutes" integer,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Schedule" OWNER TO kampushub;

--
-- Name: Semester; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Semester" (
    id text NOT NULL,
    "userId" text NOT NULL,
    name text NOT NULL,
    "academicYear" text NOT NULL,
    type public."SemesterType" NOT NULL,
    "startDate" timestamp(3) without time zone NOT NULL,
    "endDate" timestamp(3) without time zone NOT NULL,
    "isActive" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Semester" OWNER TO kampushub;

--
-- Name: Session; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."Session" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "refreshTokenHash" text NOT NULL,
    "deviceName" text,
    "ipAddress" text,
    "userAgent" text,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "lastUsedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


ALTER TABLE public."Session" OWNER TO kampushub;

--
-- Name: User; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."User" (
    id text NOT NULL,
    email text NOT NULL,
    "passwordHash" text NOT NULL,
    role public."Role" DEFAULT 'STUDENT'::public."Role" NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "emailVerifiedAt" timestamp(3) without time zone
);


ALTER TABLE public."User" OWNER TO kampushub;

--
-- Name: VerificationToken; Type: TABLE; Schema: public; Owner: kampushub
--

CREATE TABLE public."VerificationToken" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "tokenHash" text NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "usedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."VerificationToken" OWNER TO kampushub;

--
-- Data for Name: Assignment; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Assignment" (id, "userId", "courseId", title, description, deadline, priority, status, "attachmentUrl", "reminderAt", "submittedAt", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Attendance; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Attendance" (id, "userId", "courseId", "meetingDate", status, notes, "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Course; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Course" (id, "userId", "semesterId", code, name, credits, lecturer, room, color, notes, "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Exam; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Exam" (id, "userId", "courseId", type, title, "examDate", "startTime", "endTime", room, topics, "reminderAt", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Grade; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Grade" (id, "userId", "courseId", "finalScore", letter, weight, "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: GradeComponent; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."GradeComponent" (id, "gradeId", name, score, weight, "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: LegacyScheduledNotification; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."LegacyScheduledNotification" (id, "userId", type, title, message, "readAt", "scheduledFor", "createdAt") FROM stdin;
\.


--
-- Data for Name: Notification; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Notification" (id, "userId", type, title, message, "readAt", "scheduledFor", "createdAt") FROM stdin;
209728e0-d455-4169-b6ca-8e36fd7debdb	ba075136-a9db-4cbe-ab68-9be842e80f18	SYSTEM	Selamat datang di KampusHub	Akun Anda siap digunakan untuk mengatur aktivitas akademik.	2026-12-14 15:30:29.018	\N	2026-12-14 15:30:25.826
\.


--
-- Data for Name: PasswordResetToken; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."PasswordResetToken" (id, "userId", "tokenHash", "expiresAt", "usedAt", "createdAt") FROM stdin;
\.


--
-- Data for Name: Profile; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Profile" (id, "userId", name, "studentId", university, faculty, major, timezone) FROM stdin;
5f2643dc-dfde-4cbc-a149-a5416f70b552	ba075136-a9db-4cbe-ab68-9be842e80f18	Rifqi Susanto	\N	\N	\N	\N	Asia/Jakarta
\.


--
-- Data for Name: ReminderDelivery; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."ReminderDelivery" (id, "userId", "createdAt") FROM stdin;
\.


--
-- Data for Name: Schedule; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Schedule" (id, "userId", "courseId", "dayOfWeek", "startTime", "endTime", room, "lectureType", "onlineUrl", "reminderMinutes", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Semester; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Semester" (id, "userId", name, "academicYear", type, "startDate", "endDate", "isActive", "createdAt", "updatedAt") FROM stdin;
\.


--
-- Data for Name: Session; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."Session" (id, "userId", "refreshTokenHash", "deviceName", "ipAddress", "userAgent", "expiresAt", "lastUsedAt", "createdAt", "updatedAt") FROM stdin;
0124100f-9cb0-4fa0-8476-41b16739b6ae	ba075136-a9db-4cbe-ab68-9be842e80f18	$argon2id$v=19$m=65536,t=1,p=16$svfKwqtH0eyW1Z6xx47hyQ$8U9HKxCqQUnAG0ZDP5kpnXci09hrCeoXZmX1WPlsz3c	KampusHub android	172.19.0.1	ExpoGo/58.0.7	2027-01-13 20:38:46.167	2026-12-14 20:38:46.167	2026-12-14 20:38:46.15	2026-12-14 20:38:46.167
\.


--
-- Data for Name: User; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."User" (id, email, "passwordHash", role, "createdAt", "updatedAt", "emailVerifiedAt") FROM stdin;
ba075136-a9db-4cbe-ab68-9be842e80f18	rfqiii1511@gmail.com	$argon2id$v=19$m=65536,t=1,p=16$9/Aflz1MiU3bJJVj7OXv4g$zzjfrUThHGXwhbvel/SjfXqEBTEG099g6jJ0uLsWwh4	STUDENT	2026-12-14 15:30:25.82	2026-12-14 15:30:25.82	\N
\.


--
-- Data for Name: VerificationToken; Type: TABLE DATA; Schema: public; Owner: kampushub
--

COPY public."VerificationToken" (id, "userId", "tokenHash", "expiresAt", "usedAt", "createdAt") FROM stdin;
b403f288-ed72-4a9f-bf58-22de947acb58	ba075136-a9db-4cbe-ab68-9be842e80f18	6e911d69cde79bfa90456fe640f1395ce2f9a8c02d4a8a74dcf297a3b9fc529b	2026-12-15 15:30:25.82	\N	2026-12-14 15:30:25.829
\.


--
-- Name: Assignment Assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Assignment"
    ADD CONSTRAINT "Assignment_pkey" PRIMARY KEY (id);


--
-- Name: Attendance Attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Attendance"
    ADD CONSTRAINT "Attendance_pkey" PRIMARY KEY (id);


--
-- Name: Course Course_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_pkey" PRIMARY KEY (id);


--
-- Name: Exam Exam_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Exam"
    ADD CONSTRAINT "Exam_pkey" PRIMARY KEY (id);


--
-- Name: GradeComponent GradeComponent_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."GradeComponent"
    ADD CONSTRAINT "GradeComponent_pkey" PRIMARY KEY (id);


--
-- Name: Grade Grade_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Grade"
    ADD CONSTRAINT "Grade_pkey" PRIMARY KEY (id);


--
-- Name: LegacyScheduledNotification LegacyScheduledNotification_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."LegacyScheduledNotification"
    ADD CONSTRAINT "LegacyScheduledNotification_pkey" PRIMARY KEY (id);


--
-- Name: Notification Notification_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Notification"
    ADD CONSTRAINT "Notification_pkey" PRIMARY KEY (id);


--
-- Name: PasswordResetToken PasswordResetToken_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."PasswordResetToken"
    ADD CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY (id);


--
-- Name: Profile Profile_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Profile"
    ADD CONSTRAINT "Profile_pkey" PRIMARY KEY (id);


--
-- Name: ReminderDelivery ReminderDelivery_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."ReminderDelivery"
    ADD CONSTRAINT "ReminderDelivery_pkey" PRIMARY KEY (id);


--
-- Name: Schedule Schedule_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Schedule"
    ADD CONSTRAINT "Schedule_pkey" PRIMARY KEY (id);


--
-- Name: Semester Semester_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Semester"
    ADD CONSTRAINT "Semester_pkey" PRIMARY KEY (id);


--
-- Name: Session Session_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Session"
    ADD CONSTRAINT "Session_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: VerificationToken VerificationToken_pkey; Type: CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."VerificationToken"
    ADD CONSTRAINT "VerificationToken_pkey" PRIMARY KEY (id);


--
-- Name: Assignment_courseId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Assignment_courseId_idx" ON public."Assignment" USING btree ("courseId");


--
-- Name: Assignment_userId_deadline_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Assignment_userId_deadline_idx" ON public."Assignment" USING btree ("userId", deadline);


--
-- Name: Attendance_userId_courseId_meetingDate_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "Attendance_userId_courseId_meetingDate_key" ON public."Attendance" USING btree ("userId", "courseId", "meetingDate");


--
-- Name: Attendance_userId_meetingDate_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Attendance_userId_meetingDate_idx" ON public."Attendance" USING btree ("userId", "meetingDate");


--
-- Name: Course_userId_semesterId_code_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "Course_userId_semesterId_code_key" ON public."Course" USING btree ("userId", "semesterId", code);


--
-- Name: Course_userId_semesterId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Course_userId_semesterId_idx" ON public."Course" USING btree ("userId", "semesterId");


--
-- Name: Exam_courseId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Exam_courseId_idx" ON public."Exam" USING btree ("courseId");


--
-- Name: Exam_userId_examDate_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Exam_userId_examDate_idx" ON public."Exam" USING btree ("userId", "examDate");


--
-- Name: GradeComponent_gradeId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "GradeComponent_gradeId_idx" ON public."GradeComponent" USING btree ("gradeId");


--
-- Name: Grade_userId_courseId_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "Grade_userId_courseId_key" ON public."Grade" USING btree ("userId", "courseId");


--
-- Name: Grade_userId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Grade_userId_idx" ON public."Grade" USING btree ("userId");


--
-- Name: LegacyScheduledNotification_scheduledFor_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "LegacyScheduledNotification_scheduledFor_idx" ON public."LegacyScheduledNotification" USING btree ("scheduledFor");


--
-- Name: LegacyScheduledNotification_userId_readAt_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "LegacyScheduledNotification_userId_readAt_idx" ON public."LegacyScheduledNotification" USING btree ("userId", "readAt");


--
-- Name: Notification_scheduledFor_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Notification_scheduledFor_idx" ON public."Notification" USING btree ("scheduledFor");


--
-- Name: Notification_userId_readAt_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Notification_userId_readAt_idx" ON public."Notification" USING btree ("userId", "readAt");


--
-- Name: PasswordResetToken_tokenHash_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON public."PasswordResetToken" USING btree ("tokenHash");


--
-- Name: PasswordResetToken_userId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "PasswordResetToken_userId_idx" ON public."PasswordResetToken" USING btree ("userId");


--
-- Name: Profile_userId_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "Profile_userId_key" ON public."Profile" USING btree ("userId");


--
-- Name: ReminderDelivery_userId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "ReminderDelivery_userId_idx" ON public."ReminderDelivery" USING btree ("userId");


--
-- Name: Schedule_courseId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Schedule_courseId_idx" ON public."Schedule" USING btree ("courseId");


--
-- Name: Schedule_userId_dayOfWeek_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Schedule_userId_dayOfWeek_idx" ON public."Schedule" USING btree ("userId", "dayOfWeek");


--
-- Name: Semester_userId_isActive_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Semester_userId_isActive_idx" ON public."Semester" USING btree ("userId", "isActive");


--
-- Name: Semester_userId_name_academicYear_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "Semester_userId_name_academicYear_key" ON public."Semester" USING btree ("userId", name, "academicYear");


--
-- Name: Session_expiresAt_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Session_expiresAt_idx" ON public."Session" USING btree ("expiresAt");


--
-- Name: Session_userId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "Session_userId_idx" ON public."Session" USING btree ("userId");


--
-- Name: User_email_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "User_email_key" ON public."User" USING btree (email);


--
-- Name: VerificationToken_tokenHash_key; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE UNIQUE INDEX "VerificationToken_tokenHash_key" ON public."VerificationToken" USING btree ("tokenHash");


--
-- Name: VerificationToken_userId_idx; Type: INDEX; Schema: public; Owner: kampushub
--

CREATE INDEX "VerificationToken_userId_idx" ON public."VerificationToken" USING btree ("userId");


--
-- Name: Assignment Assignment_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Assignment"
    ADD CONSTRAINT "Assignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Course"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Assignment Assignment_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Assignment"
    ADD CONSTRAINT "Assignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Attendance Attendance_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Attendance"
    ADD CONSTRAINT "Attendance_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Course"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Attendance Attendance_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Attendance"
    ADD CONSTRAINT "Attendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Course Course_semesterId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES public."Semester"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Course Course_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Exam Exam_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Exam"
    ADD CONSTRAINT "Exam_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Course"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Exam Exam_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Exam"
    ADD CONSTRAINT "Exam_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: GradeComponent GradeComponent_gradeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."GradeComponent"
    ADD CONSTRAINT "GradeComponent_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES public."Grade"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Grade Grade_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Grade"
    ADD CONSTRAINT "Grade_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Course"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Grade Grade_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Grade"
    ADD CONSTRAINT "Grade_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Notification Notification_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Notification"
    ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PasswordResetToken PasswordResetToken_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."PasswordResetToken"
    ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Profile Profile_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Profile"
    ADD CONSTRAINT "Profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ReminderDelivery ReminderDelivery_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."ReminderDelivery"
    ADD CONSTRAINT "ReminderDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON DELETE CASCADE;


--
-- Name: Schedule Schedule_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Schedule"
    ADD CONSTRAINT "Schedule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Course"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Schedule Schedule_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Schedule"
    ADD CONSTRAINT "Schedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Semester Semester_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Semester"
    ADD CONSTRAINT "Semester_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Session Session_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."Session"
    ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: VerificationToken VerificationToken_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kampushub
--

ALTER TABLE ONLY public."VerificationToken"
    ADD CONSTRAINT "VerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict AqqPofNgsAJWOomukFdpaby9Gmc7h6aI2xoFElamtidHR4psA0QOoOiaoclBCV4

