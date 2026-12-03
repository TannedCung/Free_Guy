"""
Author: Joon Sung Park (joonspk@stanford.edu)

File: maze.py
Description: Defines the Maze class, which represents the map of the simulated
world in a 2-dimensional matrix.
"""

from __future__ import annotations

import json
import math
from typing import Any

from constant import env_matrix
from global_methods import read_file_to_list


class Maze:
    maze_name: str
    maze_width: int
    maze_height: int
    sq_tile_size: int
    special_constraint: str
    collision_maze: list[list[str]]
    tiles: list[list[dict[str, Any]]]
    address_tiles: dict[str, set[tuple[int, int]]]

    def __init__(self, maze_name: str) -> None:
        # READING IN THE BASIC META INFORMATION ABOUT THE MAP
        self.maze_name = maze_name
        # Reading in the meta information about the world. If you want tp see the
        # example variables, check out the maze_meta_info.json file.
        with open(f"{env_matrix}/maze_meta_info.json") as meta_f:
            meta_info = json.load(meta_f)
        # <maze_width> and <maze_height> denote the number of tiles make up the
        # height and width of the map.
        self.maze_width = int(meta_info["maze_width"])
        self.maze_height = int(meta_info["maze_height"])
        # <sq_tile_size> denotes the pixel height/width of a tile.
        self.sq_tile_size = int(meta_info["sq_tile_size"])
        # <special_constraint> is a string description of any relevant special
        # constraints the world might have.
        # e.g., "planning to stay at home all day and never go out of her home"
        self.special_constraint = meta_info["special_constraint"]

        # READING IN SPECIAL BLOCKS
        # Special blocks are those that are colored in the Tiled map.

        # Here is an example row for the arena block file:
        # e.g., "25335, Double Studio, Studio, Common Room"
        # And here is another example row for the game object block file:
        # e.g, "25331, Double Studio, Studio, Bedroom 2, Painting"

        # Notice that the first element here is the color marker digit from the
        # Tiled export. Then we basically have the block path:
        # World, Sector, Arena, Game Object -- again, these paths need to be
        # unique within an instance of Reverie.
        blocks_folder = f"{env_matrix}/special_blocks"

        _wb = blocks_folder + "/world_blocks.csv"
        wb_rows = read_file_to_list(_wb, header=False)
        wb = wb_rows[0][-1]

        _sb = blocks_folder + "/sector_blocks.csv"
        sb_rows = read_file_to_list(_sb, header=False)
        sb_dict: dict[str, str] = dict()
        for _r in sb_rows:
            sb_dict[_r[0]] = _r[-1]

        _ab = blocks_folder + "/arena_blocks.csv"
        ab_rows = read_file_to_list(_ab, header=False)
        ab_dict: dict[str, str] = dict()
        for _r in ab_rows:
            ab_dict[_r[0]] = _r[-1]

        _gob = blocks_folder + "/game_object_blocks.csv"
        gob_rows = read_file_to_list(_gob, header=False)
        gob_dict: dict[str, str] = dict()
        for _r in gob_rows:
            gob_dict[_r[0]] = _r[-1]

        _slb = blocks_folder + "/spawning_location_blocks.csv"
        slb_rows = read_file_to_list(_slb, header=False)
        slb_dict: dict[str, str] = dict()
        for _r in slb_rows:
            slb_dict[_r[0]] = _r[-1]

        # [SECTION 3] Reading in the matrices
        # This is your typical two dimensional matrices. It's made up of 0s and
        # the number that represents the color block from the blocks folder.
        maze_folder = f"{env_matrix}/maze"

        _cm = maze_folder + "/collision_maze.csv"
        collision_maze_raw = read_file_to_list(_cm, header=False)[0]
        _sm = maze_folder + "/sector_maze.csv"
        sector_maze_raw = read_file_to_list(_sm, header=False)[0]
        _am = maze_folder + "/arena_maze.csv"
        arena_maze_raw = read_file_to_list(_am, header=False)[0]
        _gom = maze_folder + "/game_object_maze.csv"
        game_object_maze_raw = read_file_to_list(_gom, header=False)[0]
        _slm = maze_folder + "/spawning_location_maze.csv"
        spawning_location_maze_raw = read_file_to_list(_slm, header=False)[0]

        # Loading the maze. The mazes are taken directly from the json exports of
        # Tiled maps. They should be in csv format.
        # Importantly, they are "not" in a 2-d matrix format -- they are single
        # row matrices with the length of width x height of the maze. So we need
        # to convert here.
        # We can do this all at once since the dimension of all these matrices are
        # identical (e.g., 70 x 40).
        # example format: [['0', '0', ... '25309', '0',...], ['0',...]...]
        # 25309 is the collision bar number right now.
        tw: int = int(meta_info["maze_width"])
        self.collision_maze = [collision_maze_raw[i : i + tw] for i in range(0, len(collision_maze_raw), tw)]
        sector_maze: list[list[str]] = [sector_maze_raw[i : i + tw] for i in range(0, len(collision_maze_raw), tw)]
        arena_maze: list[list[str]] = [arena_maze_raw[i : i + tw] for i in range(0, len(collision_maze_raw), tw)]
        game_object_maze: list[list[str]] = [
            game_object_maze_raw[i : i + tw] for i in range(0, len(collision_maze_raw), tw)
        ]
        spawning_location_maze: list[list[str]] = [
            spawning_location_maze_raw[i : i + tw] for i in range(0, len(collision_maze_raw), tw)
        ]

        # Build self.tiles, default game_object events, and reverse self.address_tiles
        # in a single pass over (maze_height x maze_width).
        self.tiles = []
        self.address_tiles = {}
        sb_get = sb_dict.get
        ab_get = ab_dict.get
        gob_get = gob_dict.get
        slb_get = slb_dict.get
        address_tiles = self.address_tiles
        for i in range(self.maze_height):
            row: list[dict[str, Any]] = []
            c_row = self.collision_maze[i]
            s_row = sector_maze[i]
            a_row = arena_maze[i]
            g_row = game_object_maze[i]
            sl_row = spawning_location_maze[i]
            for j in range(self.maze_width):
                sector = sb_get(s_row[j], "")
                arena = ab_get(a_row[j], "")
                game_object = gob_get(g_row[j], "")
                spawning_location = slb_get(sl_row[j], "")
                events: set[Any] = set()

                coord = (j, i)
                if sector:
                    add_s = f"{wb}:{sector}"
                    if add_s in address_tiles:
                        address_tiles[add_s].add(coord)
                    else:
                        address_tiles[add_s] = {coord}
                if arena:
                    add_a = f"{wb}:{sector}:{arena}"
                    if add_a in address_tiles:
                        address_tiles[add_a].add(coord)
                    else:
                        address_tiles[add_a] = {coord}
                if game_object:
                    object_name = f"{wb}:{sector}:{arena}:{game_object}"
                    events.add((object_name, None, None, None))
                    if object_name in address_tiles:
                        address_tiles[object_name].add(coord)
                    else:
                        address_tiles[object_name] = {coord}
                if spawning_location:
                    add_sl = f"<spawn_loc>{spawning_location}"
                    if add_sl in address_tiles:
                        address_tiles[add_sl].add(coord)
                    else:
                        address_tiles[add_sl] = {coord}

                row.append(
                    {
                        "world": wb,
                        "sector": sector,
                        "arena": arena,
                        "game_object": game_object,
                        "spawning_location": spawning_location,
                        "collision": c_row[j] != "0",
                        "events": events,
                    }
                )
            self.tiles.append(row)

    def turn_coordinate_to_tile(self, px_coordinate: tuple[int, int]) -> tuple[int, int]:
        """
        Turns a pixel coordinate to a tile coordinate.

        INPUT
          px_coordinate: The pixel coordinate of our interest. Comes in the x, y
                         format.
        OUTPUT
          tile coordinate (x, y): The tile coordinate that corresponds to the
                                  pixel coordinate.
        EXAMPLE OUTPUT
          Given (1600, 384), outputs (50, 12)
        """
        x = math.ceil(px_coordinate[0] / self.sq_tile_size)
        y = math.ceil(px_coordinate[1] / self.sq_tile_size)
        return (x, y)

    def access_tile(self, tile: tuple[int, int]) -> dict[str, Any]:
        """
        Returns the tiles details dictionary that is stored in self.tiles of the
        designated x, y location.

        INPUT
          tile: The tile coordinate of our interest in (x, y) form.
        OUTPUT
          The tile detail dictionary for the designated tile.
        EXAMPLE OUTPUT
          Given (58, 9),
          self.tiles[9][58] = {'world': 'double studio',
                'sector': 'double studio', 'arena': 'bedroom 2',
                'game_object': 'bed', 'spawning_location': 'bedroom-2-a',
                'collision': False,
                'events': {('double studio:double studio:bedroom 2:bed',
                           None, None)}}
        """
        x = tile[0]
        y = tile[1]
        return self.tiles[y][x]

    def get_tile_path(self, tile: tuple[int, int], level: str) -> str:
        """
        Get the tile string address given its coordinate. You designate the level
        by giving it a string level description.

        INPUT:
          tile: The tile coordinate of our interest in (x, y) form.
          level: world, sector, arena, or game object
        OUTPUT
          The string address for the tile.
        EXAMPLE OUTPUT
          Given tile=(58, 9), and level=arena,
          "double studio:double studio:bedroom 2"
        """
        x = tile[0]
        y = tile[1]
        tile_data = self.tiles[y][x]

        path = f"{tile_data['world']}"
        if level == "world":
            return path
        else:
            path += f":{tile_data['sector']}"

        if level == "sector":
            return path
        else:
            path += f":{tile_data['arena']}"

        if level == "arena":
            return path
        else:
            path += f":{tile_data['game_object']}"

        return path

    def get_nearby_tiles(self, tile: tuple[int, int], vision_r: int) -> list[tuple[int, int]]:
        """
        Given the current tile and vision_r, return a list of tiles that are
        within the radius. Note that this implementation looks at a square
        boundary when determining what is within the radius.
        i.e., for vision_r, returns x's.
        x x x x x
        x x x x x
        x x P x x
        x x x x x
        x x x x x

        INPUT:
          tile: The tile coordinate of our interest in (x, y) form.
          vision_r: The radius of the persona's vision.
        OUTPUT:
          nearby_tiles: a list of tiles that are within the radius.
        """
        left_end = 0
        if tile[0] - vision_r > left_end:
            left_end = tile[0] - vision_r

        right_end = self.maze_width - 1
        if tile[0] + vision_r + 1 < right_end:
            right_end = tile[0] + vision_r + 1

        bottom_end = self.maze_height - 1
        if tile[1] + vision_r + 1 < bottom_end:
            bottom_end = tile[1] + vision_r + 1

        top_end = 0
        if tile[1] - vision_r > top_end:
            top_end = tile[1] - vision_r

        return [(i, j) for i in range(left_end, right_end) for j in range(top_end, bottom_end)]

    def add_event_from_tile(self, curr_event: tuple[Any, ...], tile: tuple[int, int]) -> None:
        """
        Add an event triple to a tile.

        INPUT:
          curr_event: Current event triple.
            e.g., ('double studio:double studio:bedroom 2:bed', None,
                    None)
          tile: The tile coordinate of our interest in (x, y) form.
        OUPUT:
          None
        """
        self.tiles[tile[1]][tile[0]]["events"].add(curr_event)

    def remove_event_from_tile(self, curr_event: tuple[Any, ...], tile: tuple[int, int]) -> None:
        """
        Remove an event triple from a tile.

        INPUT:
          curr_event: Current event triple.
            e.g., ('double studio:double studio:bedroom 2:bed', None,
                    None)
          tile: The tile coordinate of our interest in (x, y) form.
        OUPUT:
          None
        """
        curr_tile_ev_cp = self.tiles[tile[1]][tile[0]]["events"].copy()
        for event in curr_tile_ev_cp:
            if event == curr_event:
                self.tiles[tile[1]][tile[0]]["events"].remove(event)

    def turn_event_from_tile_idle(self, curr_event: tuple[Any, ...], tile: tuple[int, int]) -> None:
        curr_tile_ev_cp = self.tiles[tile[1]][tile[0]]["events"].copy()
        for event in curr_tile_ev_cp:
            if event == curr_event:
                self.tiles[tile[1]][tile[0]]["events"].remove(event)
                new_event = (event[0], None, None, None)
                self.tiles[tile[1]][tile[0]]["events"].add(new_event)

    def remove_subject_events_from_tile(self, subject: str, tile: tuple[int, int]) -> None:
        """
        Remove an event triple that has the input subject from a tile.

        INPUT:
          subject: "Isabella Rodriguez"
          tile: The tile coordinate of our interest in (x, y) form.
        OUPUT:
          None
        """
        curr_tile_ev_cp = self.tiles[tile[1]][tile[0]]["events"].copy()
        for event in curr_tile_ev_cp:
            if event[0] == subject:
                self.tiles[tile[1]][tile[0]]["events"].remove(event)
