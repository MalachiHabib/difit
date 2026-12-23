import { describe, it, expect } from 'vitest';

import { getFileExtension } from '../../utils/fileUtils';

import { isImageFile } from './imageUtils';

describe('imageUtils', () => {
  describe('isImageFile', () => {
    it('identifies common image extensions correctly', () => {
      const imageFiles = [
        'photo.jpg',
        'image.jpeg',
        'logo.png',
        'animation.gif',
        'bitmap.bmp',
        'vector.svg',
        'modern.webp',
        'favicon.ico',
        'photo.tiff',
        'picture.tif',
        'modern.avif',
        'mobile.heic',
        'camera.heif',
      ];

      imageFiles.forEach((filename) => {
        expect(isImageFile(filename)).toBe(true);
      });
    });

    it('handles case insensitive extensions', () => {
      const caseVariations = [
        'photo.JPG',
        'image.JPEG',
        'logo.PNG',
        'animation.GIF',
        'bitmap.BMP',
        'vector.SVG',
        'modern.WEBP',
        'favicon.ICO',
        'Photo.Jpg',
        'Image.Png',
      ];

      caseVariations.forEach((filename) => {
        expect(isImageFile(filename)).toBe(true);
      });
    });

    it('rejects non-image files', () => {
      const nonImageFiles = [
        'document.pdf',
        'script.js',
        'style.css',
        'data.json',
        'text.txt',
        'archive.zip',
        'video.mp4',
        'audio.mp3',
        'presentation.pptx',
        'spreadsheet.xlsx',
        'code.tsx',
        'config.yml',
      ];

      nonImageFiles.forEach((filename) => {
        expect(isImageFile(filename)).toBe(false);
      });
    });
  });

  describe('getFileExtension', () => {
    it('extracts file extensions correctly', () => {
      expect(getFileExtension('photo.jpg')).toBe('jpg');
      expect(getFileExtension('image.JPEG')).toBe('jpeg');
      expect(getFileExtension('logo.PNG')).toBe('png');
      expect(getFileExtension('animation.gif')).toBe('gif');
    });
  });
});
