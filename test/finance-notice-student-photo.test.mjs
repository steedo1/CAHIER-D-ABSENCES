import test from "node:test";
import assert from "node:assert/strict";
import { noticeStudentPhotoPath } from "../src/lib/finance/notice-student-photo.ts";
test("same-origin protected paths even when internal API emits an absolute host",()=>{
  assert.equal(noticeStudentPhotoPath("http://localhost:10000/api/media/student-photo/abc?v=123","abc"),"/api/media/student-photo/abc?v=123");
  assert.equal(noticeStudentPhotoPath("https://mon-cahier-test.onrender.com/api/media/student-photo/abc?v=123","abc"),"/api/media/student-photo/abc?v=123");
  assert.equal(noticeStudentPhotoPath("/api/media/student-photo/abc?v=123","abc"),"/api/media/student-photo/abc?v=123");
});
test("no public bucket or arbitrary URL and no cross-student photo",()=>{
  assert.equal(noticeStudentPhotoPath("https://example.com/image.jpg","abc"),null);
  assert.equal(noticeStudentPhotoPath("/api/media/student-photo/other","abc"),null);
  assert.equal(noticeStudentPhotoPath(null,"abc"),null);
  assert.equal(noticeStudentPhotoPath("/api/media/student-photo/abc?v=invalid","abc"),"/api/media/student-photo/abc");
});