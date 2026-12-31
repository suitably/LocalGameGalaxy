/**
 * The header arrow of a page inside the draw pot leads to the list of pots, not to the hub (#2364)
 * [ID: DRAWPOT-BACK-TO-POTS]
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';

export function useBackToPots(): void {
  const navigate = useNavigate();
  const { setHomeAction } = useHeaderLayout();
  useEffect(() => {
    setHomeAction(() => navigate('/games/drawpot'));
    return () => setHomeAction(null);
  }, [navigate, setHomeAction]);
}
