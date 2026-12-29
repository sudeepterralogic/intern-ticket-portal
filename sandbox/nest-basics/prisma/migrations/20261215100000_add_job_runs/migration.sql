-- CreateTable
CREATE TABLE `JobRun` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `jobName` VARCHAR(50) NOT NULL,
    `trigger` VARCHAR(10) NOT NULL,
    `triggeredById` INTEGER NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finishedAt` DATETIME(3) NULL,
    `closedCount` INTEGER NOT NULL DEFAULT 0,
    `closedTickets` JSON NULL,
    `error` VARCHAR(255) NULL,

    INDEX `JobRun_jobName_startedAt_idx`(`jobName`, `startedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
