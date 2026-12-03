import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getIngredients,
  createIngredient,
  updateIngredient,
  deleteIngredient,
} from '../services/ingredientService';

export const useIngredients = () => {
  const [ingredients, setIngredients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [mutationError, setMutationError] = useState<Error | null>(null);

  const requestIdRef = useRef(0);

  const fetchIngredients = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    try {
      setLoading(true);
      setError(null);
      const data = await getIngredients();
      if (requestId === requestIdRef.current) {
        setIngredients(data || []);
      }
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err as Error);
      }
      console.error('Error fetching ingredients:', err);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchIngredients();
  }, [fetchIngredients]);

  const clearMutationError = useCallback(() => {
    setMutationError(null);
  }, []);

  const addIngredient = useCallback(
    async (ingredientData: any) => {
      try {
        setMutationError(null);
        await createIngredient(ingredientData);
        await fetchIngredients();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error creating ingredient:', err);
        return false;
      }
    },
    [fetchIngredients]
  );

  const editIngredient = useCallback(
    async (id: string, updates: any) => {
      try {
        setMutationError(null);
        await updateIngredient(id, updates);
        await fetchIngredients();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error updating ingredient:', err);
        return false;
      }
    },
    [fetchIngredients]
  );

  const removeIngredient = useCallback(
    async (id: string) => {
      try {
        setMutationError(null);
        await deleteIngredient(id);
        await fetchIngredients();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error deleting ingredient:', err);
        return false;
      }
    },
    [fetchIngredients]
  );

  return {
    ingredients,
    loading,
    error,
    mutationError,
    clearMutationError,
    refetch: fetchIngredients,
    addIngredient,
    editIngredient,
    removeIngredient,
  };
};
