--
-- PostgreSQL database dump
--

\restrict 6p6N2yvg9uOU1lfLFwKlL6h6RRfjwLY4OHFFr9KiVEJtKOdYo1ecWVg5zh8Xlyk

-- Dumped from database version 16.14
-- Dumped by pg_dump version 16.14

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.items (
    id integer NOT NULL,
    telegram_message_id integer,
    telegram_document_id character varying(255),
    name character varying(255) NOT NULL,
    size bigint DEFAULT 0,
    mime_type character varying(255) DEFAULT 'application/octet-stream'::character varying,
    is_folder boolean DEFAULT false NOT NULL,
    parent_id integer,
    owner_phone character varying(20) NOT NULL,
    access_hash character varying(255),
    file_reference text,
    dc_id integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.items_id_seq OWNED BY public.items.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id integer NOT NULL,
    user_phone character varying(20) NOT NULL,
    session_string text NOT NULL,
    api_id integer NOT NULL,
    api_hash character varying(255) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sessions_id_seq OWNED BY public.sessions.id;


--
-- Name: shares; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shares (
    id integer NOT NULL,
    item_id integer NOT NULL,
    token character varying(64) NOT NULL,
    expires_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: shares_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shares_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shares_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shares_id_seq OWNED BY public.shares.id;


--
-- Name: items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items ALTER COLUMN id SET DEFAULT nextval('public.items_id_seq'::regclass);


--
-- Name: sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions ALTER COLUMN id SET DEFAULT nextval('public.sessions_id_seq'::regclass);


--
-- Name: shares id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shares ALTER COLUMN id SET DEFAULT nextval('public.shares_id_seq'::regclass);


--
-- Data for Name: items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.items (id, telegram_message_id, telegram_document_id, name, size, mime_type, is_folder, parent_id, owner_phone, access_hash, file_reference, dc_id, created_at, updated_at) FROM stdin;
3	5574	5836757609192891856	CoverDTC.psd	2415441	application/octet-stream	f	\N	963996907425	-3301797406300867640	AQAAFcZrH8cJH+D7zHQu6ofUmJvaQ0+jLg==	4	2026-12-14 02:37:54.4546	2026-12-14 02:37:54.4546
4	5575	5836757609192891903	Screenshot_20261214-144048.jpg	129070	image/jpeg	f	\N	963996907425	8128160334710825143	AQAAFcdrH9mbpIac7AXCYBh855zmXcLYKw==	4	2026-12-14 03:57:07.844944	2026-12-14 03:57:07.844944
5	\N	\N	test	0	application/octet-stream	t	\N	963996907425	\N	\N	\N	2026-12-14 03:59:32.20636	2026-12-14 03:59:32.20636
\.


--
-- Data for Name: sessions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sessions (id, user_phone, session_string, api_id, api_hash, created_at) FROM stdin;
2	+10000000000	fake	12345	fakehash	2026-12-12 04:28:22.732632
4	963996907425	1BAAOMTQ5LjE1NC4xNjcuOTEBu25/f/NZiNKjD8W/tIJ0aU3vTcrYir4DUgSA3LODKc/I5bQ4Ab3g2qWvatq7jbe//30xUDrH6tQNij9xD0Rao+1hNg8+5jhzF1fnCB6QqugwvgpgLNM7/pSAI5Xzg5UdqyeMF53MW8/8xl7q9YKkxZ+92h5jkjLJpl4yCiPcsQVJPqvMCH9ZUROwUjks3jM3kaT4gB4nFVtAzsNOtmFrkTm5qfOk0My18XnUaXu2sqiTx7wUSWhyonrVDjZV1VqZwEV8wqIwpy/X8rXkNZfbH/BcDOvBT90d3BhJoxgSfHRO983xtDM7Gx9d0dcktSDMC1KloZTKXoN92D9VV391Kaw=	37573453	7db21e559c1cdcc25986c019d3159824	2026-12-12 05:13:10.635467
\.


--
-- Data for Name: shares; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.shares (id, item_id, token, expires_at, created_at) FROM stdin;
\.


--
-- Name: items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.items_id_seq', 5, true);


--
-- Name: sessions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.sessions_id_seq', 4, true);


--
-- Name: shares_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.shares_id_seq', 1, false);


--
-- Name: items items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_user_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_phone_key UNIQUE (user_phone);


--
-- Name: shares shares_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_pkey PRIMARY KEY (id);


--
-- Name: shares shares_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_token_key UNIQUE (token);


--
-- Name: idx_items_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_items_owner ON public.items USING btree (owner_phone);


--
-- Name: idx_items_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_items_parent ON public.items USING btree (parent_id);


--
-- Name: items items_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.items(id) ON DELETE SET NULL;


--
-- Name: shares shares_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 6p6N2yvg9uOU1lfLFwKlL6h6RRfjwLY4OHFFr9KiVEJtKOdYo1ecWVg5zh8Xlyk

