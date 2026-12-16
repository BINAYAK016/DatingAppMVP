CREATE INDEX selfie_reviews_post_approved ON selfie_reviews(post_id) WHERE state='approved';
CREATE INDEX selfie_reviews_owner_recent ON selfie_reviews(owner,created_at DESC);
CREATE INDEX area_presence_expires ON area_presence(expires_at);
CREATE INDEX posts_nearby_active ON posts(nearby_until) WHERE nearby_until IS NOT NULL;
