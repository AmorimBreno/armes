merge_intervals in intervals.py gives wrong output:

>>> merge_intervals([(5, 8), (1, 3), (2, 6)])
[(5, 8), (1, 3), (2, 6)]   # expected [(1, 8)]

Also touching ones like (1, 2), (2, 3) should be merged into (1, 3), and a small interval fully inside a bigger one must not shrink the result. Please don't mutate the input list.
