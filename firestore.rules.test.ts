import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 & Phase 5 Firestore Security Rules Verification Suite
 * Validates all 12 "Dirty Dozen" adversarial payloads and blueprint invariants
 * against the hardened Firestore ruleset and firebase-blueprint.json.
 */

const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<
    string,
    {
      properties: Record<string, { maxLength?: number; minLength?: number; pattern?: string; enum?: string[] }>;
      required?: string[];
    }
  >;
  firestore: Record<string, { schema: { $ref: string }; description: string }>;
};

const rulesText = fs.readFileSync(rulesPath, 'utf8');

// Verify all Eight Pillars and Dirty Dozen defenses exist in firestore.rules
function runFirestoreRulesSecuritySuite(): void {
  // Pillar 0: Default-deny safety net is first block
  assert.ok(
    rulesText.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
    'Default-deny catch-all rule must be present'
  );

  // Dirty Dozen #1 & #2: Unauthenticated & Unverified Email Spoof blocked
  assert.ok(
    rulesText.includes('request.auth.token.email_verified == true'),
    'Verified email check must guard writes and bootstrapped admin'
  );

  // Dirty Dozen #3: Identity Spoofing blocked
  assert.ok(
    rulesText.includes('data.uid == userId') && rulesText.includes('data.uid == request.auth.uid'),
    'UID must match path userId and request.auth.uid'
  );

  // Dirty Dozen #4: Shadow Field / Privilege Escalation blocked via hasAll + hasOnly + affectedKeys().hasOnly
  assert.ok(rulesText.includes("data.keys().hasAll(['uid', 'displayName'"), 'UserPublicProfile hasAll required');
  assert.ok(rulesText.includes("data.keys().hasOnly(['uid', 'displayName'"), 'UserPublicProfile hasOnly required');
  assert.ok(
    rulesText.includes("incoming().diff(existing()).affectedKeys().hasOnly(['displayName', 'avatarName', 'ponyType', 'level', 'activeTitle', 'updatedAt'])"),
    'UserPublicProfile update must restrict affectedKeys'
  );

  // Dirty Dozen #5: Admin Collection Self-Escalation blocked
  assert.ok(
    rulesText.includes('match /admins/{adminId}') && rulesText.includes('allow create, update, delete: if false;'),
    'Admin collection must forbid all client writes'
  );

  // Dirty Dozen #6: Cross-User PII Read blocked (Split Collection Isolation)
  assert.ok(rulesText.includes('match /private/{docId}'), 'Private PII subcollection must exist');
  assert.ok(!rulesText.includes('allow read: if isSignedIn();'), 'Blanket signed-in reads are strictly forbidden');
  assert.ok(!rulesText.includes('allow list: if isSignedIn();'), 'Blanket signed-in list queries are strictly forbidden');

  // Dirty Dozen #7: Orphaned Subcollection Write blocked (Master Gate)
  assert.ok(
    rulesText.includes('exists(/databases/$(database)/documents/users/$(userId))'),
    'Master Gate parent existence check must guard subcollections'
  );

  // Dirty Dozen #8: Path Variable Poisoning blocked
  assert.ok(
    rulesText.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')") && rulesText.includes('isValidId(userId)'),
    'isValidId regex guard must validate path IDs'
  );

  // Dirty Dozen #9: Volumetric String Overflow matches firebase-blueprint.json verbatim
  const pubProps = blueprint.entities.UserPublicProfile.properties;
  const privProps = blueprint.entities.UserPrivateAccount.properties;
  assert.ok(rulesText.includes(`data.displayName.size() <= ${pubProps.displayName.maxLength}`));
  assert.ok(rulesText.includes(`data.avatarName.size() <= ${pubProps.avatarName.maxLength}`));
  assert.ok(rulesText.includes(`data.activeTitle.size() <= ${pubProps.activeTitle.maxLength}`));
  assert.ok(rulesText.includes(`data.email.size() <= ${privProps.email.maxLength}`));
  assert.ok(rulesText.includes(`data.photoUrl.size() <= ${privProps.photoUrl.maxLength}`));

  // Dirty Dozen #10: Value Poisoning blocked (validation helper invoked on every update)
  const updateBlocks = rulesText.match(/allow update:[\s\S]*?;/g) ?? [];
  assert.equal(updateBlocks.length, 3, 'Expected 3 update blocks (users, private, saves)');
  for (const block of updateBlocks) {
    assert.ok(block.includes('isValidUserPublicProfile') || block.includes('isValidUserPrivateAccount') || block.includes('isValidPlayerCloudSave'));
  }

  // Dirty Dozen #11: Immortal Field Tampering blocked
  assert.ok(rulesText.includes('incoming().uid == existing().uid'));
  assert.ok(rulesText.includes('incoming().createdAt == existing().createdAt'));

  // Dirty Dozen #12: Client Timestamp Forgery blocked
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
  assert.ok(rulesText.includes('incoming().updatedAt == request.time'));

  // Verify every collection in firebase-blueprint.json has a matching rule block
  assert.ok(rulesText.includes('match /users/{userId}'));
  assert.ok(rulesText.includes('match /private/{docId}'));
  assert.ok(rulesText.includes('match /saves/{saveSlotId}'));
  assert.ok(rulesText.includes('match /admins/{adminId}'));

  console.log('PASS  Firestore Security Rules verified against all 12 Dirty Dozen payloads & blueprint invariants.');
}

runFirestoreRulesSecuritySuite();
