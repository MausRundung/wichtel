CREATE TABLE `assignments` (
	`id` char(26) NOT NULL,
	`draw_round_id` char(26) NOT NULL,
	`giver_participant_id` char(26) NOT NULL,
	`receiver_participant_id` char(26) NOT NULL,
	`revealed_at` datetime(3),
	`gift_ready_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `assignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_assign_giver` UNIQUE(`draw_round_id`,`giver_participant_id`),
	CONSTRAINT `uq_assign_receiver` UNIQUE(`draw_round_id`,`receiver_participant_id`)
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` char(26) NOT NULL,
	`group_id` char(26),
	`actor_kind` enum('USER','SECRET_LINK','SYSTEM') NOT NULL,
	`actor_participant_id` char(26),
	`action` varchar(60) NOT NULL,
	`target_type` varchar(30),
	`target_id` char(26),
	`meta` json,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `draw_rounds` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`round_no` int unsigned NOT NULL,
	`status` enum('RUNNING','COMPLETED','FAILED','SUPERSEDED') NOT NULL,
	`algorithm` varchar(40) NOT NULL DEFAULT 'feasible-random-v1',
	`stats` json,
	`failure_reason` enum('IMPOSSIBLE_CONSTRAINTS','TOO_FEW_PARTICIPANTS','INTERNAL_ERROR'),
	`failure_detail` json,
	`created_by_participant_id` char(26) NOT NULL,
	`started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`finished_at` datetime(3),
	CONSTRAINT `draw_rounds_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_round_no` UNIQUE(`group_id`,`round_no`)
);
--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` char(26) NOT NULL,
	`group_id` char(26),
	`recipient_email` varchar(255) NOT NULL,
	`template` varchar(40) NOT NULL,
	`payload` json NOT NULL,
	`status` enum('QUEUED','SENDING','SENT','FAILED','CANCELLED') NOT NULL DEFAULT 'QUEUED',
	`attempts` tinyint unsigned NOT NULL DEFAULT 0,
	`next_attempt_at` datetime(3),
	`sent_at` datetime(3),
	`last_error` varchar(500),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `email_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exclusion_requests` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`requester_participant_id` char(26) NOT NULL,
	`target_participant_id` char(26) NOT NULL,
	`reason` varchar(300),
	`status` enum('PENDING','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING',
	`decided_by_participant_id` char(26),
	`decided_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `exclusion_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exclusions` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`participant_low_id` char(26) NOT NULL,
	`participant_high_id` char(26) NOT NULL,
	`created_by_participant_id` char(26),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `exclusions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_exclusion_pair` UNIQUE(`group_id`,`participant_low_id`,`participant_high_id`)
);
--> statement-breakpoint
CREATE TABLE `groups` (
	`id` char(26) NOT NULL,
	`name` varchar(120) NOT NULL,
	`organizer_user_id` char(26) NOT NULL,
	`status` enum('OPEN','DRAWN','COMPLETED','ARCHIVED','CANCELLED') NOT NULL DEFAULT 'OPEN',
	`currency` char(3) NOT NULL DEFAULT 'EUR',
	`budget_cents` int unsigned,
	`event_date` date,
	`settings` json NOT NULL,
	`current_round_id` char(26),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `join_links` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`token_lookup_hash` char(64) NOT NULL,
	`token_ciphertext` text NOT NULL,
	`status` enum('ACTIVE','PAUSED','REVOKED','EXPIRED','EXHAUSTED') NOT NULL DEFAULT 'ACTIVE',
	`max_uses` int unsigned,
	`uses` int unsigned NOT NULL DEFAULT 0,
	`expires_at` datetime(3),
	`created_by_participant_id` char(26) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`revoked_at` datetime(3),
	CONSTRAINT `join_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_join_lookup` UNIQUE(`token_lookup_hash`)
);
--> statement-breakpoint
CREATE TABLE `login_codes` (
	`id` char(26) NOT NULL,
	`email` varchar(255) NOT NULL,
	`code_hash` char(64) NOT NULL,
	`attempts` tinyint unsigned NOT NULL DEFAULT 0,
	`expires_at` datetime(3) NOT NULL,
	`consumed_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `login_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `participants` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`user_id` char(26),
	`role` enum('ORGANIZER','MEMBER') NOT NULL DEFAULT 'MEMBER',
	`status` enum('INVITED','ACTIVE','DECLINED') NOT NULL DEFAULT 'INVITED',
	`display_name` varchar(80) NOT NULL,
	`email` varchar(255),
	`access_lookup_hash` char(64),
	`access_ciphertext` text,
	`access_rotated_at` datetime(3),
	`wishlist_text` text,
	`wishlist_links` json,
	`joined_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `participants_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_participant_user` UNIQUE(`group_id`,`user_id`),
	CONSTRAINT `uq_participant_access` UNIQUE(`access_lookup_hash`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`token_hash` char(64) NOT NULL,
	`user_agent` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`last_seen_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	`revoked_at` datetime(3),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_sessions_token` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` char(26) NOT NULL,
	`email` varchar(255) NOT NULL,
	`email_verified_at` datetime(3),
	`display_name` varchar(80) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_users_email` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `assignments` ADD CONSTRAINT `assignments_draw_round_id_draw_rounds_id_fk` FOREIGN KEY (`draw_round_id`) REFERENCES `draw_rounds`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `draw_rounds` ADD CONSTRAINT `draw_rounds_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `email_outbox` ADD CONSTRAINT `email_outbox_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `exclusion_requests` ADD CONSTRAINT `exclusion_requests_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `exclusions` ADD CONSTRAINT `exclusions_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `groups` ADD CONSTRAINT `groups_organizer_user_id_users_id_fk` FOREIGN KEY (`organizer_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `join_links` ADD CONSTRAINT `join_links_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `participants` ADD CONSTRAINT `participants_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `participants` ADD CONSTRAINT `participants_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_assign_round` ON `assignments` (`draw_round_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_group` ON `audit_log` (`group_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_action` ON `audit_log` (`action`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_rounds_group` ON `draw_rounds` (`group_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_outbox_status` ON `email_outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `idx_exreq_group_status` ON `exclusion_requests` (`group_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_exclusions_group` ON `exclusions` (`group_id`);--> statement-breakpoint
CREATE INDEX `idx_groups_organizer` ON `groups` (`organizer_user_id`);--> statement-breakpoint
CREATE INDEX `idx_groups_status` ON `groups` (`status`);--> statement-breakpoint
CREATE INDEX `idx_join_group` ON `join_links` (`group_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_login_codes_email` ON `login_codes` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_participants_group_status` ON `participants` (`group_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_participants_email` ON `participants` (`email`);--> statement-breakpoint
CREATE INDEX `idx_sessions_user` ON `sessions` (`user_id`);