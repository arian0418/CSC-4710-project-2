-- Run from the repository root with the mariadb client.
CREATE DATABASE IF NOT EXISTS csc4710 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE csc4710;
SOURCE db/schema.sql
