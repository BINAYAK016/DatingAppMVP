ALTER TABLE comments ADD COLUMN private_with uuid REFERENCES users ON DELETE SET NULL;
WITH RECURSIVE thread_roots(id,post_id,participant,path) AS (
 SELECT id,post_id,author,ARRAY[id] FROM comments WHERE parent_id IS NULL
 UNION ALL
 SELECT c.id,c.post_id,r.participant,r.path||c.id FROM comments c JOIN thread_roots r ON c.parent_id=r.id AND c.post_id=r.post_id WHERE NOT c.id=ANY(r.path)
)
UPDATE comments c SET private_with=r.participant FROM thread_roots r WHERE c.id=r.id;
UPDATE comments SET private_with=author WHERE private_with IS NULL;
