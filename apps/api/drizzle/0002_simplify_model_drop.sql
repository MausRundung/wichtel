DROP TABLE `exclusion_requests`;--> statement-breakpoint
DROP TABLE `exclusions`;--> statement-breakpoint
DROP TABLE `join_links`;--> statement-breakpoint
DROP INDEX `idx_participants_group_status` ON `participants`;--> statement-breakpoint
DROP INDEX `idx_rounds_group` ON `draw_rounds`;--> statement-breakpoint
UPDATE `groups` SET `status` = 'ARCHIVED' WHERE `status` = 'COMPLETED';--> statement-breakpoint
ALTER TABLE `groups` MODIFY COLUMN `status` enum('OPEN','DRAWN','ARCHIVED','CANCELLED') NOT NULL DEFAULT 'OPEN';--> statement-breakpoint
ALTER TABLE `groups` ADD `join_code` varchar(32);--> statement-breakpoint
UPDATE `groups` SET `join_code` = SUBSTRING(MD5(`id`), 1, 16) WHERE `join_code` IS NULL;--> statement-breakpoint
ALTER TABLE `groups` MODIFY COLUMN `join_code` varchar(32) NOT NULL;--> statement-breakpoint
ALTER TABLE `groups` ADD `join_enabled` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `groups` ADD `max_participants` int unsigned;--> statement-breakpoint
ALTER TABLE `groups` ADD CONSTRAINT `uq_groups_join_code` UNIQUE(`join_code`);--> statement-breakpoint
CREATE INDEX `idx_participants_group` ON `participants` (`group_id`);--> statement-breakpoint
CREATE INDEX `idx_rounds_group` ON `draw_rounds` (`group_id`);--> statement-breakpoint
ALTER TABLE `assignments` DROP COLUMN `gift_ready_at`;--> statement-breakpoint
ALTER TABLE `draw_rounds` DROP COLUMN `status`;--> statement-breakpoint
ALTER TABLE `draw_rounds` DROP COLUMN `failure_reason`;--> statement-breakpoint
ALTER TABLE `draw_rounds` DROP COLUMN `failure_detail`;--> statement-breakpoint
ALTER TABLE `participants` DROP COLUMN `status`;