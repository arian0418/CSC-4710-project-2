-- Run from the repository root with the mariadb client.
CREATE DATABASE flooring CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE flooring;
SOURCE db/schema.sql
