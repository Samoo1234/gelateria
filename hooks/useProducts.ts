import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getProductsWithCost,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/productService';

export const useProducts = () => {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [mutationError, setMutationError] = useState<Error | null>(null);

  const requestIdRef = useRef(0);

  const fetchProducts = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    try {
      setLoading(true);
      setError(null);
      const data = await getProductsWithCost();
      if (requestId === requestIdRef.current) {
        setProducts(data || []);
      }
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err as Error);
      }
      console.error('Error fetching products:', err);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const clearMutationError = useCallback(() => {
    setMutationError(null);
  }, []);

  const addProduct = useCallback(
    async (productData: any) => {
      try {
        setMutationError(null);
        await createProduct(productData);
        await fetchProducts();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error creating product:', err);
        return false;
      }
    },
    [fetchProducts]
  );

  const editProduct = useCallback(
    async (id: string, updates: any) => {
      try {
        setMutationError(null);
        await updateProduct(id, updates);
        await fetchProducts();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error updating product:', err);
        return false;
      }
    },
    [fetchProducts]
  );

  const removeProduct = useCallback(
    async (id: string) => {
      try {
        setMutationError(null);
        await deleteProduct(id);
        await fetchProducts();
        return true;
      } catch (err) {
        setMutationError(err as Error);
        console.error('Error deleting product:', err);
        return false;
      }
    },
    [fetchProducts]
  );

  return {
    products,
    loading,
    error,
    mutationError,
    clearMutationError,
    refetch: fetchProducts,
    addProduct,
    editProduct,
    removeProduct,
  };
};
