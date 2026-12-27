import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { Blob as NodeBlob } from 'node:buffer';

// jsdom's Blob does not survive fake-indexeddb's structured clone; Node's does.
(globalThis as unknown as { Blob: unknown }).Blob = NodeBlob;
