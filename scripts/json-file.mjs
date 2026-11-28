// 로컬 JSON 파일 읽기·원자 저장(임시 파일에 쓴 뒤 이름 바꾸기). 같은 파일 저장은 순서대로 처리한다.
import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function readJsonFile(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

const queues = new Map();
export function writeJsonFile(file, value) {
  const next = (queues.get(file) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      await mkdir(dirname(file), {recursive: true});
      await writeFile(`${file}.tmp`, JSON.stringify(value), 'utf8');
      await rename(`${file}.tmp`, file);
    });
  queues.set(file, next);
  return next;
}
