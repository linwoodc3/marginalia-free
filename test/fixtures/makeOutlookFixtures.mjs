/**
 * Builds the two Outlook .msg test messages at test time, so no binary file
 * is checked in or carried by the move bundle.
 *
 *   node test/fixtures/makeOutlookFixtures.mjs <output dir>
 *   import { makeOutlookFixtures } from './fixtures/makeOutlookFixtures.mjs'
 *
 * Library: @kenjiuno/msgreader (already a Marginalia dependency; the same
 * package src/services/outlookEmail.ts reads mail with). Its `burn()` in
 * lib/Burner writes the Compound File Binary container (MS-CFB) that Outlook
 * .msg files use. This file lays out the Outlook message inside it per
 * MS-OXMSG:
 *   - __substg1.0_<id><type> streams hold strings (type 001F, UTF-16LE)
 *     and binary values (type 0102)
 *   - __properties_version1.0 holds fixed-size values (dates as FILETIME,
 *     integers), 16 bytes each after a 32-byte header (8 bytes inside an
 *     attachment or recipient folder)
 *   - __attach_version1.0_#00000000 is the first attachment's folder
 *   - __nameid_version1.0 is the (here empty) named-property map
 *
 * The values match what the earlier sample files contained (from the
 * msgreader project's own test/sent.msg and test/test2.msg), so the tests
 * in test/emailCatchUp.test.mjs check the same things.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { burn } = require('@kenjiuno/msgreader/lib/Burner');
const { TypeEnum } = require('@kenjiuno/msgreader/lib/Reader');

const PT_LONG = 0x0003;
const PT_SYSTIME = 0x0040;

const utf16 = (text) => Buffer.from(text, 'utf16le');
const stringStream = (id, text) => [`__substg1.0_${id}001F`, utf16(text)];
const binaryStream = (id, bytes) => [`__substg1.0_${id}0102`, Buffer.from(bytes)];

/** 100-nanosecond intervals since 1601-01-01 UTC, as Outlook stores dates. */
function fileTime(iso) {
  const value = (BigInt(Date.parse(iso)) + 11644473600000n) * 10000n;
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(value);
  return bytes;
}

function int32(value) {
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32LE(value);
  return bytes;
}

/** A property stream: header, then one 16-byte entry per fixed-size value. */
function propertyStream(header, values) {
  const entries = values.map(([id, type, value]) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt32LE(((id << 16) | type) >>> 0, 0);
    entry.writeUInt32LE(0x6, 4); // readable and writable
    value.copy(entry, 8);
    return entry;
  });
  return Buffer.concat([header, ...entries]);
}

function messageHeader({ attachments = 0, recipients = 0 } = {}) {
  const header = Buffer.alloc(32);
  header.writeUInt32LE(recipients, 8); // next recipient ID
  header.writeUInt32LE(attachments, 12); // next attachment ID
  header.writeUInt32LE(recipients, 16);
  header.writeUInt32LE(attachments, 20);
  return header;
}

/** Folder tree -> the flattened entry list burn() expects, Root Entry first. */
function compoundFile(tree) {
  const entries = [{ name: 'Root Entry', type: TypeEnum.ROOT, length: 0, children: [] }];
  const add = (parent, items) => {
    for (const [name, value] of items) {
      const index = entries.length;
      entries[parent].children.push(index);
      if (Buffer.isBuffer(value)) {
        // A plain copy: burn() reads a small Buffer's shared memory pool, not the Buffer itself.
        const bytes = new Uint8Array(value);
        entries.push({ name, type: TypeEnum.DOCUMENT, length: bytes.length, binaryProvider: () => bytes });
      } else {
        entries.push({ name, type: TypeEnum.DIRECTORY, length: 0, children: [] });
        add(index, value);
      }
    }
  };
  add(0, tree);
  return Buffer.from(burn(entries));
}

const nameIdFolder = ['__nameid_version1.0', [
  binaryStream('0002', []),
  binaryStream('0003', []),
  binaryStream('0004', []),
]];

const sender = [
  stringStream('0C1A', 'xmailuser'),
  stringStream('0C1E', 'SMTP'),
  stringStream('0C1F', 'xmailuser@xmailserver.test'),
  stringStream('5D01', 'xmailuser@xmailserver.test'),
];

/** Submitted 08:19:04 and delivered 08:19:00: two different dates, as Outlook can record. */
export function sentMessage() {
  return compoundFile([
    stringStream('001A', 'IPM.Note'),
    stringStream('0037', 'Sent time'),
    stringStream('1000', 'Test mail'),
    ...sender,
    ['__properties_version1.0', propertyStream(messageHeader(), [
      [0x0039, PT_SYSTIME, fileTime('2021-02-15T08:19:04Z')], // client submit time
      [0x0E06, PT_SYSTIME, fileTime('2021-02-15T08:19:00Z')], // message delivery time
    ])],
    nameIdFolder,
  ]);
}

/** One plain-text attachment named A.txt. */
export function attachmentMessage() {
  return compoundFile([
    stringStream('001A', 'IPM.Note'),
    stringStream('0037', 'Attachment'),
    stringStream('1000', 'See the attached file.'),
    ...sender,
    ['__properties_version1.0', propertyStream(messageHeader({ attachments: 1 }), [
      [0x0039, PT_SYSTIME, fileTime('2021-02-15T08:20:00Z')],
    ])],
    ['__attach_version1.0_#00000000', [
      stringStream('3704', 'A.txt'), // short file name
      stringStream('3707', 'A.txt'), // long file name
      stringStream('370E', 'text/plain'),
      binaryStream('3701', Buffer.from('Attachment text that the preview must not show.\r\n')),
      ['__properties_version1.0', propertyStream(Buffer.alloc(8), [
        [0x0E21, PT_LONG, int32(0)], // attachment number
        [0x3705, PT_LONG, int32(1)], // attached by value
      ])],
    ]],
    nameIdFolder,
  ]);
}

export function makeOutlookFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  const files = { sent: path.join(dir, 'outlook-sent.msg'), attachment: path.join(dir, 'outlook-attachment.msg') };
  writeFileSync(files.sent, sentMessage());
  writeFileSync(files.attachment, attachmentMessage());
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: node test/fixtures/makeOutlookFixtures.mjs <output dir>');
    process.exit(2);
  }
  console.log(Object.values(makeOutlookFixtures(dir)).join('\n'));
}
