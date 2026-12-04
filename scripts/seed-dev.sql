-- Development seed. Runs only against the local Docker Compose database
-- (see `npm run db:seed`). Fixed ids make it safe to run repeatedly.
-- Sample texts are invented for development, not excerpts from any book.
-- Identities use the dev-mock issuer, so logging in as "alice", "bob" or
-- "carol" through the dev login reuses these users.

begin;

insert into users (id, nickname, preferred_language) values
  ('00000000-0000-4000-8000-0000000000a1', 'alice', 'ko'),
  ('00000000-0000-4000-8000-0000000000a2', 'bob',   'en'),
  ('00000000-0000-4000-8000-0000000000a3', 'carol', 'ko')
on conflict do nothing;

insert into user_identities (user_id, issuer, subject, provider) values
  ('00000000-0000-4000-8000-0000000000a1', 'dev-mock', 'dev:alice', 'dev'),
  ('00000000-0000-4000-8000-0000000000a2', 'dev-mock', 'dev:bob',   'dev'),
  ('00000000-0000-4000-8000-0000000000a3', 'dev-mock', 'dev:carol', 'dev')
on conflict do nothing;

-- One work (thread) with a paper edition and an ebook edition without a page
-- count or ISBN, which exercises the percent-only path.
insert into contents (id, content_type, title_ko, title_en, original_title, created_by) values
  ('00000000-0000-4000-8000-0000000000c1', 'BOOK', '데미안', 'Demian', 'Demian',
   '00000000-0000-4000-8000-0000000000a1')
on conflict do nothing;

insert into books (content_id, author) values
  ('00000000-0000-4000-8000-0000000000c1', 'Hermann Hesse')
on conflict do nothing;

insert into book_editions
  (id, book_id, title, publisher, language, format, total_pages, source_provider, source_item_id) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000c1',
   '데미안', '개발용 출판사', 'ko', 'PAPER', 320, 'fixture', 'demian-paper'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000c1',
   'Demian', null, 'en', 'EBOOK', null, 'fixture', 'demian-ebook')
on conflict do nothing;

-- alice reads the paper edition (page 128 = 40%); bob reads the ebook at 70%.
insert into user_contents
  (user_id, content_id, edition_id, progress_type, current_page, current_percent) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', 'PAGE', 128, 40),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e2', 'PERCENT', null, 70)
on conflict do nothing;

-- Root comments spread across the book, including 40/41% and two comments in
-- the same percent with different pages (121p vs 120p of the paper edition).
insert into comments
  (id, content_id, edition_id, user_id, page, percent, content, language) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 10,  3,
   '첫 장부터 분위기가 좋아서 천천히 읽고 있어요.', 'ko'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000a2', null, 12,
   'The opening already feels like a different world.', 'en'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 80, 25,
   '여기서 잠깐 멈춰서 생각했어요.', 'ko'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 120, 37,
   '이 문장에 밑줄을 그었어요.', 'ko'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 128, 40,
   '여기까지 읽은 분들이랑 이야기하고 싶어요.', 'ko'),
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 129, 40,
   '같은 40%지만 한 페이지 뒤의 이야기예요.', 'ko'),
  ('00000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000a2', null, 41,
   'Right after the halfway turn, this scene stayed with me.', 'en'),
  ('00000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000a2', null, 70,
   'I had to put the book down after this part.', 'en'),
  ('00000000-0000-4000-8000-000000000109', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 288, 90,
   '마지막이 가까워질수록 말을 아끼게 되는 책이에요.', 'ko'),
  ('00000000-0000-4000-8000-00000000010a', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 320, 100,
   '마지막 페이지까지 왔어요.', 'ko')
on conflict do nothing;

-- A reply to the 40% comment, written on the other edition.
insert into comments
  (id, content_id, edition_id, parent_id, user_id, page, percent, content, language) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-000000000105',
   '00000000-0000-4000-8000-0000000000a2', null, 41,
   'Same here — I just reached that part too.', 'en')
on conflict do nothing;

-- Moderation samples: an operator-hidden root with a normal reply, and a
-- deleted root. They exercise the "hidden by operators" card and the
-- parent-hidden reply path.
insert into comments
  (id, content_id, edition_id, user_id, page, percent, content, language, moderation_status, deleted_at) values
  ('00000000-0000-4000-8000-00000000010b', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 96, 30,
   '운영자가 숨긴 댓글의 개발용 본문이에요.', 'ko', 'HIDDEN', null),
  ('00000000-0000-4000-8000-00000000010c', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 64, 20,
   '삭제된 댓글의 개발용 본문이에요.', 'ko', 'NORMAL', now())
on conflict do nothing;

insert into comments
  (id, content_id, edition_id, parent_id, user_id, page, percent, content, language) values
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-0000000000c1',
   '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-00000000010b',
   '00000000-0000-4000-8000-0000000000a1', 100, 31,
   '숨겨진 댓글에 달린 답글이에요.', 'ko')
on conflict do nothing;

insert into comment_likes (comment_id, user_id) values
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-0000000000a2')
on conflict do nothing;

commit;
