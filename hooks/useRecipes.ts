import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getRecipes,
  createRecipe,
  updateRecipe,
  deleteRecipe,
  createManufacturingFormula,
} from '../services/recipeService';

export type RecipeFilterType = 'MANUFACTURING' | 'COMMERCIAL_ASSEMBLY' | 'ALL';

export const useRecipes = (initialFilter: RecipeFilterType = 'ALL') => {
  const [recipes, setRecipes] = useState<any[]>([]);
  const [filter, setFilter] = useState<RecipeFilterType>(initialFilter);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [mutationError, setMutationError] = useState<Error | null>(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const fetchRecipes = useCallback(
    async (typeFilter: RecipeFilterType = filter) => {
      const requestId = ++requestIdRef.current;
      try {
        setLoading(true);
        setError(null);
        const data = await getRecipes(typeFilter);
        if (requestId === requestIdRef.current) {
          setRecipes(data || []);
        }
      } catch (err) {
        if (requestId === requestIdRef.current) {
          setError(err as Error);
        }
        console.error('Error fetching recipes:', err);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [filter]
  );

  useEffect(() => {
    void fetchRecipes(filter);
  }, [filter, fetchRecipes]);

  const clearMutationError = useCallback(() => {
    setMutationError(null);
  }, []);

  const addRecipe = useCallback(
    async (recipeData: any, items: any[]) => {
      try {
        setMutationError(null);
        await createRecipe(recipeData, items);
        await fetchRecipes(filter);
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error creating recipe:', err);
        return false;
      }
    },
    [fetchRecipes, filter]
  );

  const addManufacturingFormulaAction = useCallback(
    async (params: any) => {
      try {
        setMutationError(null);
        await createManufacturingFormula(params);
        await fetchRecipes(filter);
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error creating manufacturing formula:', err);
        return false;
      }
    },
    [fetchRecipes, filter]
  );

  const editRecipe = useCallback(
    async (id: string, updates: any) => {
      try {
        setMutationError(null);
        await updateRecipe(id, updates);
        await fetchRecipes(filter);
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error updating recipe:', err);
        return false;
      }
    },
    [fetchRecipes, filter]
  );

  const removeRecipe = useCallback(
    async (id: string) => {
      try {
        setMutationError(null);
        await deleteRecipe(id);
        await fetchRecipes(filter);
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error deleting recipe:', err);
        return false;
      }
    },
    [fetchRecipes, filter]
  );

  return {
    recipes,
    loading,
    error,
    mutationError,
    clearMutationError,
    filter,
    setFilter,
    refetch: () => fetchRecipes(filter),
    addRecipe,
    addManufacturingFormula: addManufacturingFormulaAction,
    editRecipe,
    removeRecipe,
  };
};
