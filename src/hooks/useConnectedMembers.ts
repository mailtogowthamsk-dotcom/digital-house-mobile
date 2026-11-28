import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { listConnectionsPage, type ConnectionItem } from "../api/connections.api";
import { mergeById } from "../utils/mergeById";

export function useConnectedMembers(active: boolean, unstartedOnly = false) {
  const [members, setMembers] = useState<ConnectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const cursor = useRef<number | null>(null);
  const generation = useRef(0);
  const focused = useRef(false);
  const pending = useRef(false);

  const loadPage = useCallback(async (nextCursor: number | null) => {
    if (!focused.current || pending.current) return;
    const request = generation.current;
    pending.current = true;
    const append = nextCursor != null;
    if (append) {
      setLoadingMore(true);
      setLoadMoreError(false);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const page = await listConnectionsPage(nextCursor, unstartedOnly);
      if (generation.current !== request) return;
      cursor.current = page.nextCursorId;
      setMembers((previous) =>
        append ? mergeById(previous, page.connections, (item) => item.user.id) : page.connections
      );
    } catch {
      if (generation.current !== request) return;
      if (append) setLoadMoreError(true);
      else setError("Couldn't load connections.");
    } finally {
      if (generation.current === request) {
        pending.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [unstartedOnly]);

  const reload = useCallback(() => void loadPage(null), [loadPage]);
  const loadMore = useCallback(() => {
    if (cursor.current != null) void loadPage(cursor.current);
  }, [loadPage]);

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      focused.current = true;
      reload();
      return () => {
        focused.current = false;
        generation.current += 1;
        pending.current = false;
        cursor.current = null;
        setMembers([]);
        setLoading(true);
        setLoadingMore(false);
        setLoadMoreError(false);
        setError(null);
      };
    }, [active, reload])
  );

  return { members, loading, loadingMore, error, loadMoreError, hasMore: cursor.current != null, loadMore, reload };
}
