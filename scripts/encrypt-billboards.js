#!/usr/bin/env node
/**
 * Encrypt billboard images for exclusive content
 *
 * Usage: node encrypt-billboards.js <encryption-key> <input-directory>
 *
 * This script:
 * 1. Reads all images from the input directory
 * 2. Encrypts each image using AES-GCM with the provided key
 * 3. Generates encrypted .enc files
 * 4. Creates a manifest-private.json file pointing to encrypted versions
 * 5. Preserves original manifest data (years, captions)
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const ITERATIONS = 100000;

// Extensions to encrypt
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

/**
 * Derive encryption key from password using PBKDF2
 */
function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
}

/**
 * Encrypt data using AES-256-GCM
 */
function encryptData(data, password) {
  // Generate salt and IV
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);

  // Derive key from password
  const key = deriveKey(password, salt);

  // Encrypt
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const encrypted = Buffer.concat([
    cipher.update(data),
    cipher.final(),
    cipher.getAuthTag()
  ]);

  // Combine salt + iv + encrypted data
  return Buffer.concat([salt, iv, encrypted]);
}

/**
 * Encrypt an image file
 */
function encryptImage(inputPath, outputPath, password) {
  const data = fs.readFileSync(inputPath);
  const encrypted = encryptData(data, password);

  // Convert to base64 for easier handling
  const base64 = encrypted.toString('base64');
  fs.writeFileSync(outputPath, base64);

  console.log(`✓ Encrypted: ${path.basename(inputPath)} → ${path.basename(outputPath)}`);
}

/**
 * Read manifest file
 */
function readManifest(dir) {
  const manifestPath = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return null;
  }

  try {
    const content = fs.readFileSync(manifestPath, 'utf8');
    return JSON.parse(content);
  } catch (e) {
    console.warn(`Warning: Could not read manifest.json: ${e.message}`);
    return null;
  }
}

/**
 * Get all image files in directory
 */
function getImageFiles(dir) {
  const files = [];

  if (fs.existsSync(dir)) {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const ext = path.extname(item).toLowerCase();
      if (IMAGE_EXTENSIONS.includes(ext)) {
        files.push(path.join(dir, item));
      }
    }
  }

  return files.sort();
}

/**
 * Main function
 */
function main() {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.log('Usage: node encrypt-billboards.js <encryption-key> <input-directory>');
    console.log('');
    console.log('Example: node encrypt-billboards.js mySecretKey ./public/assets/billboards');
    console.log('');
    console.log('This will create:');
    console.log('  - manifest-private.json (references encrypted files)');
    console.log('  - [filename].enc files (encrypted versions of images)');
    process.exit(1);
  }

  const encryptionKey = args[0];
  const inputDir = args[1];

  if (!fs.existsSync(inputDir)) {
    console.error(`Error: Input directory does not exist: ${inputDir}`);
    process.exit(1);
  }

  console.log(`🔐 Encrypting billboards with key: ${encryptionKey.substring(0, 3)}***`);
  console.log(`📁 Input directory: ${inputDir}`);
  console.log('');

  // Read existing manifest
  const manifest = readManifest(inputDir);
  const photoData = manifest?.photos || [];

  // Create a map of filename -> photo data
  const photoMap = new Map();
  for (const photo of photoData) {
    if (photo.file) {
      photoMap.set(photo.file, photo);
    }
  }

  // Get all image files
  const imageFiles = getImageFiles(inputDir);
  console.log(`Found ${imageFiles.length} image files`);

  if (imageFiles.length === 0) {
    console.log('No images to encrypt. Exiting.');
    process.exit(0);
  }

  // Encrypt each image
  const encryptedPhotos = [];

  for (const imagePath of imageFiles) {
    const filename = path.basename(imagePath);
    const encryptedFilename = filename + '.enc';
    const encryptedPath = path.join(inputDir, encryptedFilename);

    try {
      encryptImage(imagePath, encryptedPath, encryptionKey);

      // Get photo data from manifest or create default
      const photo = photoMap.get(filename) || {
        file: filename,
        year: new Date().getFullYear().toString(),
        caption: filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
      };

      // Add to private manifest
      encryptedPhotos.push({
        file: filename, // Original filename for fallback
        privateFile: encryptedFilename, // Encrypted version
        year: photo.year || '',
        caption: photo.caption || filename
      });

    } catch (e) {
      console.error(`✗ Failed to encrypt ${filename}: ${e.message}`);
    }
  }

  // Write private manifest
  const privateManifest = {
    _README: 'Private manifest with exclusive encrypted content. Generated by encrypt-billboards.js',
    photos: encryptedPhotos
  };

  const manifestPath = path.join(inputDir, 'manifest-private.json');
  fs.writeFileSync(manifestPath, JSON.stringify(privateManifest, null, 2));

  console.log('');
  console.log(`✓ Created manifest-private.json with ${encryptedPhotos.length} encrypted photos`);
  console.log('');
  console.log('🎉 Encryption complete!');
  console.log('');
  console.log('To use encrypted content:');
  console.log('1. Deploy the .enc files and manifest-private.json to your server');
  console.log('2. Enter the encryption key in the game\'s welcome screen');
  console.log('3. The game will automatically load encrypted versions when key matches');
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { encryptData, deriveKey };
