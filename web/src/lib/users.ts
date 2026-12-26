// ユーザー情報アクセス（既存 app.js の users 系関数を移植）
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { CACHE_DURATION } from './constants';
import type { UserData } from './types';

let usersMapCache: Record<string, UserData> | null = null;
let usersMapCacheTime = 0;

/**
 * 全ユーザーを1回で取得しキャッシュ（N+1 削減）。
 */
export async function getUsersMap(
  forceRefresh = false,
): Promise<Record<string, UserData>> {
  const now = Date.now();
  if (
    !forceRefresh &&
    usersMapCache &&
    now - usersMapCacheTime < CACHE_DURATION
  ) {
    return usersMapCache;
  }
  const snap = await getDocs(collection(db, 'users'));
  const map: Record<string, UserData> = {};
  snap.forEach((d) => {
    map[d.id] = d.data() as UserData;
  });
  usersMapCache = map;
  usersMapCacheTime = now;
  return map;
}

export function invalidateUsersMapCache() {
  usersMapCache = null;
  usersMapCacheTime = 0;
}

export async function getUserData(userId: string): Promise<UserData | null> {
  const usersMap = await getUsersMap();
  if (usersMap[userId]) return usersMap[userId];
  const d = await getDoc(doc(db, 'users', userId));
  return d.exists() ? (d.data() as UserData) : null;
}

export async function createUserData(
  userId: string,
  userName: string,
  email: string,
): Promise<void> {
  await setDoc(doc(db, 'users', userId), {
    userId,
    userName,
    email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  invalidateUsersMapCache();
}

export async function updateUserName(
  userId: string,
  newUserName: string,
): Promise<void> {
  await updateDoc(doc(db, 'users', userId), {
    userName: newUserName,
    updatedAt: serverTimestamp(),
  });
  invalidateUsersMapCache();
}

/**
 * 「今日ログインした」印を users ドキュメントに残す（デイリーミッションの
 * みんなの目標を、その日ログインした人だけに絞るため）。
 * 既に今日の印があれば書き込まない。⚠️ app.js: touchUserActivity のミラー。
 */
export async function touchUserActivity(
  userId: string,
  dateKey: string,
): Promise<void> {
  try {
    const current = await getUserData(userId);
    if (current?.lastActiveDateKey === dateKey) return;
    await setDoc(
      doc(db, 'users', userId),
      { lastActiveDateKey: dateKey, lastActiveAt: serverTimestamp() },
      { merge: true },
    );
    invalidateUsersMapCache();
  } catch (e) {
    // 記録できなくてもアプリは動く（自分は必ずグラフに載る）
    console.warn('[ユーザー] ログイン記録に失敗:', e);
  }
}

/**
 * お気に入り種目の追加・解除。arrayUnion/arrayRemove なので
 * 別端末で同時に操作しても互いの変更を消さない。
 */
export async function setFavoriteExercise(
  userId: string,
  exerciseKey: string,
  on: boolean,
): Promise<void> {
  await updateDoc(doc(db, 'users', userId), {
    favoriteExercises: on ? arrayUnion(exerciseKey) : arrayRemove(exerciseKey),
  });
  invalidateUsersMapCache();
}

/**
 * 年末年始レイドのログインボーナスを受け取る。今日ぶんを新しく受け取れたら true。
 * 日付を arrayUnion で足すだけなので、何度呼んでも、別の端末で開いても1日1回ぶん。
 * 受け取り済みかどうかは、控えを使わずに読み直して確かめる。
 */
export async function claimFreeRaidLogin(
  userId: string,
  dateKey: string,
): Promise<boolean> {
  const ref = doc(db, 'users', userId);
  const snap = await getDoc(ref);
  const days = snap.exists() ? (snap.data() as UserData).freeRaidLogins : undefined;
  if (Array.isArray(days) && days.includes(dateKey)) return false;
  await setDoc(ref, { freeRaidLogins: arrayUnion(dateKey) }, { merge: true });
  invalidateUsersMapCache();
  return true;
}

export async function checkUsernameExists(userName: string): Promise<boolean> {
  const snap = await getDocs(
    query(collection(db, 'users'), where('userName', '==', userName)),
  );
  return !snap.empty;
}

/** userId → 表示名（未設定は「名無しさん」）。usersMap を使って解決。 */
export function resolveUserName(
  usersMap: Record<string, UserData>,
  userId: string,
): string {
  return usersMap[userId]?.userName || '名無しさん';
}
